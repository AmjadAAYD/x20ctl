use std::cmp::Ordering;
use std::fs;
use std::path::PathBuf;
use std::time::{SystemTime, UNIX_EPOCH};

use base64::engine::general_purpose::STANDARD as B64;
use base64::Engine;
use sha2::{Digest, Sha256};

#[derive(Debug, Clone)]
pub struct VaultKeyMaterial {
    pub uid: String,
    pub handle: String,
    pub public_key_b64: String,
    pub private_key_pkcs8_b64: String,
    pub vault_paths: Vec<String>,
}

// ============================================================================
// Pure-Rust NIST P-256 (secp256r1) + RFC 6979 Deterministic ECDSA (IEEE P1363)
// Zero extra external dependencies; 100% compatible with WebCrypto & .NET PKCS#8.
// ============================================================================

type U256 = [u64; 4]; // Little-endian limbs: [l0, l1, l2, l3]

const ZERO: U256 = [0, 0, 0, 0];
const ONE: U256 = [1, 0, 0, 0];

// p = 2^256 - 2^224 + 2^192 + 2^96 - 1
const P: U256 = [
    0xFFFF_FFFF_FFFF_FFFF,
    0x0000_0000_FFFF_FFFF,
    0x0000_0000_0000_0000,
    0xFFFF_FFFF_0000_0001,
];
const P_MINUS_2: U256 = [
    0xFFFF_FFFF_FFFF_FFFD,
    0x0000_0000_FFFF_FFFF,
    0x0000_0000_0000_0000,
    0xFFFF_FFFF_0000_0001,
];

// n = FFFFFFFF 00000000 FFFFFFFF FFFFFFFF BCE6FAAD A7179E84 F3B9CAC2 FC632551
const N: U256 = [
    0xF3B9_CAC2_FC63_2551,
    0xBCE6_FAAD_A717_9E84,
    0xFFFF_FFFF_FFFF_FFFF,
    0xFFFF_FFFF_0000_0000,
];
const N_MINUS_2: U256 = [
    0xF3B9_CAC2_FC63_254F,
    0xBCE6_FAAD_A717_9E84,
    0xFFFF_FFFF_FFFF_FFFF,
    0xFFFF_FFFF_0000_0000,
];

// Generator G = (GX, GY)
const GX: U256 = [
    0xF4A1_3945_D898_C296,
    0x7703_7D81_2DEB_33A0,
    0xF8BC_E6E5_63A4_40F2,
    0x6B17_D1F2_E12C_4247,
];
const GY: U256 = [
    0xCBB6_4068_37BF_51F5,
    0x2BCE_3357_6B31_5ECE,
    0x8EE7_EB4A_7C0F_9E16,
    0x4FE3_42E2_FE1A_7F9B,
];

// Fixed ASN.1 DER prefix for P-256 SubjectPublicKeyInfo (27 bytes before 64-byte X||Y)
const P256_SPKI_PREFIX: [u8; 27] = [
    0x30, 0x59, // SEQUENCE (89 bytes)
    0x30, 0x13, // SEQUENCE AlgorithmIdentifier (19 bytes)
    0x06, 0x07, 0x2A, 0x86, 0x48, 0xCE, 0x3D, 0x02, 0x01, // OID id-ecPublicKey
    0x06, 0x08, 0x2A, 0x86, 0x48, 0xCE, 0x3D, 0x03, 0x01, 0x07, // OID prime256v1
    0x03, 0x42, 0x00, 0x04, // BIT STRING (66 bytes, 0 unused, 0x04 uncompressed)
];
const P256_OID_BYTES: [u8; 8] = [0x2A, 0x86, 0x48, 0xCE, 0x3D, 0x03, 0x01, 0x07];

#[inline]
fn u256_from_be(bytes: &[u8; 32]) -> U256 {
    [
        u64::from_be_bytes(bytes[24..32].try_into().unwrap()),
        u64::from_be_bytes(bytes[16..24].try_into().unwrap()),
        u64::from_be_bytes(bytes[8..16].try_into().unwrap()),
        u64::from_be_bytes(bytes[0..8].try_into().unwrap()),
    ]
}

#[inline]
fn u256_to_be(v: U256) -> [u8; 32] {
    let mut out = [0u8; 32];
    out[0..8].copy_from_slice(&v[3].to_be_bytes());
    out[8..16].copy_from_slice(&v[2].to_be_bytes());
    out[16..24].copy_from_slice(&v[1].to_be_bytes());
    out[24..32].copy_from_slice(&v[0].to_be_bytes());
    out
}

#[inline]
fn u256_is_zero(a: U256) -> bool {
    (a[0] | a[1] | a[2] | a[3]) == 0
}

#[inline]
fn u256_cmp(a: U256, b: U256) -> Ordering {
    for i in (0..4).rev() {
        if a[i] != b[i] {
            return a[i].cmp(&b[i]);
        }
    }
    Ordering::Equal
}

#[inline]
fn u256_bit(a: U256, idx: usize) -> bool {
    ((a[idx / 64] >> (idx % 64)) & 1) != 0
}

#[inline]
fn u256_add_raw(a: U256, b: U256) -> (U256, bool) {
    let mut out = [0u64; 4];
    let mut carry = 0u128;
    for i in 0..4 {
        let sum = u128::from(a[i]) + u128::from(b[i]) + carry;
        out[i] = sum as u64;
        carry = sum >> 64;
    }
    (out, carry != 0)
}

#[inline]
fn u256_sub_raw(a: U256, b: U256) -> (U256, bool) {
    let mut out = [0u64; 4];
    let mut borrow = 0u128;
    for i in 0..4 {
        let ai = u128::from(a[i]);
        let bi = u128::from(b[i]) + borrow;
        if ai >= bi {
            out[i] = (ai - bi) as u64;
            borrow = 0;
        } else {
            out[i] = ((1u128 << 64) + ai - bi) as u64;
            borrow = 1;
        }
    }
    (out, borrow != 0)
}

#[inline]
fn reduce_once(mut a: U256, m: U256) -> U256 {
    while u256_cmp(a, m) != Ordering::Less {
        a = u256_sub_raw(a, m).0;
    }
    a
}

#[inline]
fn add_mod(a: U256, b: U256, m: U256) -> U256 {
    let (sum, carry) = u256_add_raw(a, b);
    if carry || u256_cmp(sum, m) != Ordering::Less {
        u256_sub_raw(sum, m).0
    } else {
        sum
    }
}

#[inline]
fn sub_mod(a: U256, b: U256, m: U256) -> U256 {
    let (diff, borrow) = u256_sub_raw(a, b);
    if borrow {
        u256_add_raw(diff, m).0
    } else {
        diff
    }
}

fn mul_mod(a: U256, b: U256, m: U256) -> U256 {
    let a_red = reduce_once(a, m);
    let mut acc = ZERO;
    for i in (0..256).rev() {
        acc = add_mod(acc, acc, m);
        if u256_bit(b, i) {
            acc = add_mod(acc, a_red, m);
        }
    }
    acc
}

fn pow_mod(mut base: U256, exp: U256, m: U256) -> U256 {
    let mut res = ONE;
    base = reduce_once(base, m);
    for i in 0..256 {
        if u256_bit(exp, i) {
            res = mul_mod(res, base, m);
        }
        base = mul_mod(base, base, m);
    }
    res
}

#[inline]
fn fp_add(a: U256, b: U256) -> U256 {
    add_mod(a, b, P)
}
#[inline]
fn fp_sub(a: U256, b: U256) -> U256 {
    sub_mod(a, b, P)
}
#[inline]
fn fp_mul(a: U256, b: U256) -> U256 {
    mul_mod(a, b, P)
}
#[inline]
fn fp_sq(a: U256) -> U256 {
    mul_mod(a, a, P)
}
#[inline]
fn fp_inv(a: U256) -> U256 {
    pow_mod(a, P_MINUS_2, P)
}

#[derive(Debug, Clone, Copy)]
struct JacobianPoint {
    x: U256,
    y: U256,
    z: U256,
}

impl JacobianPoint {
    const INFINITY: Self = Self {
        x: ZERO,
        y: ONE,
        z: ZERO,
    };

    fn from_affine(x: U256, y: U256) -> Self {
        Self { x, y, z: ONE }
    }

    fn is_infinity(&self) -> bool {
        u256_is_zero(self.z)
    }

    // Standard Jacobian doubling for a = -3 (EFD dbl-2001-b)
    fn double(&self) -> Self {
        if self.is_infinity() || u256_is_zero(self.y) {
            return Self::INFINITY;
        }
        let delta = fp_sq(self.z);
        let gamma = fp_sq(self.y);
        let beta = fp_mul(self.x, gamma);
        let t1 = fp_sub(self.x, delta);
        let t2 = fp_add(self.x, delta);
        let prod = fp_mul(t1, t2);
        let alpha = fp_add(fp_add(prod, prod), prod); // 3 * (X1 - Z1^2) * (X1 + Z1^2)

        let beta2 = fp_add(beta, beta);
        let beta4 = fp_add(beta2, beta2);
        let beta8 = fp_add(beta4, beta4);

        let x3 = fp_sub(fp_sq(alpha), beta8);

        let yz = fp_add(self.y, self.z);
        let z3 = fp_sub(fp_sub(fp_sq(yz), gamma), delta);

        let gamma_sq = fp_sq(gamma);
        let g2 = fp_add(gamma_sq, gamma_sq);
        let g4 = fp_add(g2, g2);
        let g8 = fp_add(g4, g4);
        let y3 = fp_sub(fp_mul(alpha, fp_sub(beta4, x3)), g8);

        Self {
            x: x3,
            y: y3,
            z: z3,
        }
    }

    // General Jacobian addition (EFD add-2007-bl)
    fn add(&self, other: &Self) -> Self {
        if self.is_infinity() {
            return *other;
        }
        if other.is_infinity() {
            return *self;
        }
        let z1z1 = fp_sq(self.z);
        let z2z2 = fp_sq(other.z);
        let u1 = fp_mul(self.x, z2z2);
        let u2 = fp_mul(other.x, z1z1);
        let s1 = fp_mul(self.y, fp_mul(other.z, z2z2));
        let s2 = fp_mul(other.y, fp_mul(self.z, z1z1));

        if u1 == u2 {
            if s1 == s2 {
                return self.double();
            }
            return Self::INFINITY;
        }

        let h = fp_sub(u2, u1);
        let h2 = fp_add(h, h);
        let i = fp_sq(h2);
        let j = fp_mul(h, i);
        let s_diff = fp_sub(s2, s1);
        let r = fp_add(s_diff, s_diff);
        let v = fp_mul(u1, i);

        let x3 = fp_sub(fp_sub(fp_sq(r), j), fp_add(v, v));
        let s1j = fp_mul(s1, j);
        let y3 = fp_sub(fp_mul(r, fp_sub(v, x3)), fp_add(s1j, s1j));
        let z12 = fp_add(self.z, other.z);
        let z3 = fp_mul(fp_sub(fp_sub(fp_sq(z12), z1z1), z2z2), h);

        Self {
            x: x3,
            y: y3,
            z: z3,
        }
    }

    fn scalar_mul(&self, scalar: U256) -> Self {
        let mut acc = Self::INFINITY;
        for i in (0..256).rev() {
            acc = acc.double();
            if u256_bit(scalar, i) {
                acc = acc.add(self);
            }
        }
        acc
    }

    fn to_affine(&self) -> Option<(U256, U256)> {
        if self.is_infinity() {
            return None;
        }
        let z_inv = fp_inv(self.z);
        let z_inv2 = fp_sq(z_inv);
        let z_inv3 = fp_mul(z_inv2, z_inv);
        Some((fp_mul(self.x, z_inv2), fp_mul(self.y, z_inv3)))
    }
}

fn hmac_sha256(key: &[u8], parts: &[&[u8]]) -> [u8; 32] {
    let mut block_key = [0u8; 64];
    if key.len() > 64 {
        let h = Sha256::digest(key);
        block_key[..32].copy_from_slice(&h);
    } else {
        block_key[..key.len()].copy_from_slice(key);
    }

    let mut ipad = [0x36u8; 64];
    let mut opad = [0x5Cu8; 64];
    for i in 0..64 {
        ipad[i] ^= block_key[i];
        opad[i] ^= block_key[i];
    }

    let mut inner = Sha256::new();
    inner.update(ipad);
    for p in parts {
        inner.update(p);
    }
    let inner_hash = inner.finalize();

    let mut outer = Sha256::new();
    outer.update(opad);
    outer.update(inner_hash);
    let mut out = [0u8; 32];
    out.copy_from_slice(&outer.finalize());
    out
}

fn sign_p256_p1363(priv_d: U256, message: &[u8]) -> Result<[u8; 64], String> {
    if u256_is_zero(priv_d) || u256_cmp(priv_d, N) != Ordering::Less {
        return Err("Invalid P-256 private scalar".into());
    }
    let digest = Sha256::digest(message);
    let mut h1 = [0u8; 32];
    h1.copy_from_slice(&digest);
    let z = reduce_once(u256_from_be(&h1), N);
    let x_octets = u256_to_be(priv_d);
    let h_octets = u256_to_be(z);

    // RFC 6979 Section 3.2 deterministic HMAC-SHA256 DRBG
    let mut v = [0x01u8; 32];
    let mut k_mac = [0x00u8; 32];
    k_mac = hmac_sha256(&k_mac, &[&v, &[0x00], &x_octets, &h_octets]);
    v = hmac_sha256(&k_mac, &[&v]);
    k_mac = hmac_sha256(&k_mac, &[&v, &[0x01], &x_octets, &h_octets]);
    v = hmac_sha256(&k_mac, &[&v]);

    let g = JacobianPoint::from_affine(GX, GY);
    for _ in 0..64 {
        v = hmac_sha256(&k_mac, &[&v]);
        let k = u256_from_be(&v);
        if !u256_is_zero(k) && u256_cmp(k, N) == Ordering::Less {
            if let Some((rx, _)) = g.scalar_mul(k).to_affine() {
                let r = reduce_once(rx, N);
                if !u256_is_zero(r) {
                    let k_inv = pow_mod(k, N_MINUS_2, N);
                    let rd = mul_mod(r, priv_d, N);
                    let z_plus_rd = add_mod(z, rd, N);
                    let s = mul_mod(k_inv, z_plus_rd, N);
                    if !u256_is_zero(s) {
                        let mut sig = [0u8; 64];
                        sig[0..32].copy_from_slice(&u256_to_be(r));
                        sig[32..64].copy_from_slice(&u256_to_be(s));
                        return Ok(sig);
                    }
                }
            }
        }
        k_mac = hmac_sha256(&k_mac, &[&v, &[0x00]]);
        v = hmac_sha256(&k_mac, &[&v]);
    }
    Err("RFC 6979 nonce generation exhausted".into())
}

#[cfg(test)]
fn verify_p256_p1363(pub_x: U256, pub_y: U256, message: &[u8], sig: &[u8; 64]) -> bool {
    let r = u256_from_be(sig[0..32].try_into().unwrap());
    let s = u256_from_be(sig[32..64].try_into().unwrap());
    if u256_is_zero(r)
        || u256_is_zero(s)
        || u256_cmp(r, N) != Ordering::Less
        || u256_cmp(s, N) != Ordering::Less
    {
        return false;
    }
    let digest = Sha256::digest(message);
    let mut h1 = [0u8; 32];
    h1.copy_from_slice(&digest);
    let z = reduce_once(u256_from_be(&h1), N);
    let w = pow_mod(s, N_MINUS_2, N);
    let u1 = mul_mod(z, w, N);
    let u2 = mul_mod(r, w, N);

    let g = JacobianPoint::from_affine(GX, GY);
    let q = JacobianPoint::from_affine(pub_x, pub_y);
    let pt = g.scalar_mul(u1).add(&q.scalar_mul(u2));
    match pt.to_affine() {
        Some((x, _)) => reduce_once(x, N) == r,
        None => false,
    }
}

fn encode_spki_p256(pub_x: &[u8; 32], pub_y: &[u8; 32]) -> Vec<u8> {
    let mut der = Vec::with_capacity(91);
    der.extend_from_slice(&P256_SPKI_PREFIX);
    der.extend_from_slice(pub_x);
    der.extend_from_slice(pub_y);
    der
}

fn encode_pkcs8_p256(priv_d: &[u8; 32], pub_x: &[u8; 32], pub_y: &[u8; 32]) -> Vec<u8> {
    // RFC 5958 PrivateKeyInfo wrapping RFC 5915 ECPrivateKey (with publicKey [1])
    let mut ec_priv = Vec::with_capacity(109);
    ec_priv.extend_from_slice(&[0x30, 0x6B]); // SEQUENCE (107 bytes)
    ec_priv.extend_from_slice(&[0x02, 0x01, 0x01]); // version = 1
    ec_priv.extend_from_slice(&[0x04, 0x20]); // OCTET STRING (32 bytes)
    ec_priv.extend_from_slice(priv_d);
    ec_priv.extend_from_slice(&[0xA1, 0x44, 0x03, 0x42, 0x00, 0x04]); // [1] BIT STRING pubkey
    ec_priv.extend_from_slice(pub_x);
    ec_priv.extend_from_slice(pub_y);

    let mut pkcs8 = Vec::with_capacity(138);
    pkcs8.extend_from_slice(&[0x30, 0x81, 0x87]); // SEQUENCE (135 bytes)
    pkcs8.extend_from_slice(&[0x02, 0x01, 0x00]); // version = 0
    pkcs8.extend_from_slice(&[
        0x30, 0x13, // AlgorithmIdentifier SEQUENCE
        0x06, 0x07, 0x2A, 0x86, 0x48, 0xCE, 0x3D, 0x02, 0x01, // id-ecPublicKey
        0x06, 0x08, 0x2A, 0x86, 0x48, 0xCE, 0x3D, 0x03, 0x01, 0x07, // prime256v1
    ]);
    pkcs8.extend_from_slice(&[0x04, ec_priv.len() as u8]); // privateKey OCTET STRING (109 bytes)
    pkcs8.extend_from_slice(&ec_priv);
    pkcs8
}

fn read_der_tlv(input: &[u8]) -> Result<(u8, &[u8], &[u8]), String> {
    if input.len() < 2 {
        return Err("Truncated DER element".into());
    }
    let tag = input[0];
    let len_byte = input[1];
    let (len, hdr_len) = if (len_byte & 0x80) == 0 {
        (len_byte as usize, 2usize)
    } else {
        let count = (len_byte & 0x7F) as usize;
        if count == 0 || count > 4 || input.len() < 2 + count {
            return Err("Invalid DER length encoding".into());
        }
        let mut l = 0usize;
        for &b in &input[2..2 + count] {
            l = (l << 8) | (b as usize);
        }
        (l, 2 + count)
    };
    if input.len() < hdr_len + len {
        return Err("DER payload exceeds buffer".into());
    }
    Ok((tag, &input[hdr_len..hdr_len + len], &input[hdr_len + len..]))
}

fn decode_pkcs8_p256_scalar(der: &[u8]) -> Result<U256, String> {
    let (tag, body, _) = read_der_tlv(der)?;
    if tag != 0x30 {
        return Err("PKCS8 root is not a DER SEQUENCE".into());
    }
    // version INTEGER
    let (ver_tag, _, rest) = read_der_tlv(body)?;
    if ver_tag != 0x02 {
        return Err("PKCS8 missing version INTEGER".into());
    }
    // AlgorithmIdentifier SEQUENCE (must mention prime256v1 OID)
    let (alg_tag, alg_body, rest) = read_der_tlv(rest)?;
    if alg_tag != 0x30 {
        return Err("PKCS8 missing AlgorithmIdentifier".into());
    }
    if !alg_body.windows(P256_OID_BYTES.len()).any(|w| w == P256_OID_BYTES) {
        return Err("PKCS8 key is not NIST P-256 (prime256v1)".into());
    }
    // privateKey OCTET STRING wrapping ECPrivateKey SEQUENCE
    let (pk_tag, pk_octet, _) = read_der_tlv(rest)?;
    if pk_tag != 0x04 {
        return Err("PKCS8 missing privateKey OCTET STRING".into());
    }
    let (ec_tag, ec_body, _) = read_der_tlv(pk_octet)?;
    if ec_tag != 0x30 {
        return Err("ECPrivateKey is not a DER SEQUENCE".into());
    }
    let (ec_ver_tag, _, ec_rest) = read_der_tlv(ec_body)?;
    if ec_ver_tag != 0x02 {
        return Err("ECPrivateKey missing version".into());
    }
    let (key_tag, raw_key, _) = read_der_tlv(ec_rest)?;
    if key_tag != 0x04 || raw_key.is_empty() || raw_key.len() > 33 {
        return Err("ECPrivateKey invalid private scalar OCTET STRING".into());
    }
    let trimmed = if raw_key.len() == 33 && raw_key[0] == 0 {
        &raw_key[1..]
    } else if raw_key.len() <= 32 {
        raw_key
    } else {
        return Err("ECPrivateKey scalar length exceeds 32 bytes".into());
    };
    let mut scalar_be = [0u8; 32];
    scalar_be[32 - trimmed.len()..].copy_from_slice(trimmed);
    let d = u256_from_be(&scalar_be);
    if u256_is_zero(d) || u256_cmp(d, N) != Ordering::Less {
        return Err("ECPrivateKey scalar out of curve order range".into());
    }
    Ok(d)
}

fn random_p256_scalar() -> Result<U256, String> {
    let mut buf = [0u8; 32];
    for _ in 0..32 {
        getrandom::fill(&mut buf).map_err(|e| format!("OS CSPRNG failed: {e}"))?;
        let d = u256_from_be(&buf);
        if !u256_is_zero(d) && u256_cmp(d, N) == Ordering::Less {
            return Ok(d);
        }
    }
    Err("Failed to sample valid P-256 private scalar".into())
}

// ============================================================================
// Public Community Vault & Cloudflare Worker Signing API
// ============================================================================

pub fn now_unix_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

pub fn derive_uid_from_spki(spki_der: &[u8]) -> String {
    let digest = Sha256::digest(spki_der);
    let hex: String = digest.iter().take(4).map(|b| format!("{b:02X}")).collect();
    format!("X20-{}-{}", &hex[0..4], &hex[4..8])
}

pub fn generate_p256_keypair(handle: &str) -> Result<VaultKeyMaterial, String> {
    let priv_d = random_p256_scalar()?;
    let g = JacobianPoint::from_affine(GX, GY);
    let (pub_x, pub_y) = g
        .scalar_mul(priv_d)
        .to_affine()
        .ok_or_else(|| "ECDSA P-256 public point derivation failed".to_string())?;

    let d_be = u256_to_be(priv_d);
    let x_be = u256_to_be(pub_x);
    let y_be = u256_to_be(pub_y);

    let spki = encode_spki_p256(&x_be, &y_be);
    let pkcs8 = encode_pkcs8_p256(&d_be, &x_be, &y_be);

    let uid = derive_uid_from_spki(&spki);
    let public_key_b64 = B64.encode(&spki);
    let private_key_pkcs8_b64 = B64.encode(&pkcs8);
    let vault_paths = persist_vault_keypair(&uid, handle, &public_key_b64, &private_key_pkcs8_b64);

    Ok(VaultKeyMaterial {
        uid,
        handle: handle.to_string(),
        public_key_b64,
        private_key_pkcs8_b64,
        vault_paths,
    })
}

pub fn sign_worker_payload(
    private_key_pkcs8_b64: &str,
    uid: &str,
    ts_ms: u64,
    action: &str,
    payload: &str,
) -> Result<String, String> {
    let pkcs8_der = B64
        .decode(private_key_pkcs8_b64.trim())
        .map_err(|e| format!("Invalid private key base64: {e}"))?;
    let priv_d = decode_pkcs8_p256_scalar(&pkcs8_der)?;
    let message = format!("{uid}:{ts_ms}:{action}:{payload}");
    let sig = sign_p256_p1363(priv_d, message.as_bytes())?;
    // Cloudflare Worker verifies 64-byte IEEE P1363 (r || s) base64 signatures directly
    Ok(B64.encode(sig))
}

pub fn solve_pow_challenge(token: &str, difficulty: usize) -> Option<u64> {
    let diff = difficulty.clamp(1, 5);
    let target_prefix = "0".repeat(diff);
    for nonce in 0u64..1_200_000 {
        let mut hasher = Sha256::new();
        hasher.update(token.as_bytes());
        hasher.update(b":");
        hasher.update(nonce.to_string().as_bytes());
        let digest = hasher.finalize();
        let mut hex_prefix = String::with_capacity(6);
        for &b in digest.iter().take(3) {
            hex_prefix.push_str(&format!("{b:02x}"));
        }
        if hex_prefix.starts_with(&target_prefix) {
            return Some(nonce);
        }
    }
    None
}

fn candidate_vault_paths() -> Vec<PathBuf> {
    let mut paths = Vec::new();
    if let Ok(local) = std::env::var("LOCALAPPDATA") {
        paths.push(PathBuf::from(&local).join("X20Ctl").join("community-identity.json"));
        paths.push(PathBuf::from(&local).join("X20CTL").join("community-identity.json"));
    }
    if let Ok(roaming) = std::env::var("APPDATA") {
        paths.push(
            PathBuf::from(&roaming)
                .join("X20CTL-Vault")
                .join("community-identity.v1.json"),
        );
    }
    if let Ok(home) = std::env::var("HOME") {
        paths.push(
            PathBuf::from(&home)
                .join(".local")
                .join("share")
                .join("X20Ctl")
                .join("community-identity.json"),
        );
    }
    paths
}

pub fn load_vault_keypair() -> Option<VaultKeyMaterial> {
    let mut found_paths = Vec::new();
    let mut best: Option<VaultKeyMaterial> = None;

    for path in candidate_vault_paths() {
        let Ok(raw) = fs::read_to_string(&path) else {
            continue;
        };
        let Ok(v) = serde_json::from_str::<serde_json::Value>(&raw) else {
            continue;
        };
        let uid = v
            .get("Uid")
            .or_else(|| v.get("uid"))
            .and_then(|x| x.as_str())
            .unwrap_or("")
            .trim()
            .to_string();
        let handle = v
            .get("Handle")
            .or_else(|| v.get("handle"))
            .and_then(|x| x.as_str())
            .unwrap_or("")
            .trim()
            .to_string();
        let pub_b64 = v
            .get("PublicKeyBase64")
            .or_else(|| v.get("publicKey"))
            .and_then(|x| x.as_str())
            .unwrap_or("")
            .trim()
            .to_string();
        let priv_b64 = v
            .get("PrivateKeyPkcs8Base64")
            .or_else(|| v.get("privateKeyPkcs8Base64"))
            .and_then(|x| x.as_str())
            .unwrap_or("")
            .trim()
            .to_string();

        if !uid.is_empty() && !handle.is_empty() {
            found_paths.push(path.to_string_lossy().to_string());
            if best.is_none()
                || (best
                    .as_ref()
                    .is_some_and(|b| b.private_key_pkcs8_b64.is_empty())
                    && !priv_b64.is_empty())
            {
                best = Some(VaultKeyMaterial {
                    uid,
                    handle,
                    public_key_b64: pub_b64,
                    private_key_pkcs8_b64: priv_b64,
                    vault_paths: Vec::new(),
                });
            }
        }
    }

    best.map(|mut b| {
        b.vault_paths = found_paths;
        b
    })
}

pub fn persist_vault_keypair(
    uid: &str,
    handle: &str,
    public_key_b64: &str,
    private_key_pkcs8_b64: &str,
) -> Vec<String> {
    let payload = serde_json::json!({
        "Uid": uid,
        "Handle": handle,
        "PublicKeyBase64": public_key_b64,
        "PrivateKeyPkcs8Base64": private_key_pkcs8_b64,
    });
    let Ok(raw) = serde_json::to_string_pretty(&payload) else {
        return Vec::new();
    };
    let mut written = Vec::new();
    let targets = [
        std::env::var("LOCALAPPDATA")
            .ok()
            .map(|l| PathBuf::from(l).join("X20Ctl").join("community-identity.json")),
        std::env::var("APPDATA")
            .ok()
            .map(|a| PathBuf::from(a).join("X20CTL-Vault").join("community-identity.v1.json")),
        std::env::var("HOME")
            .ok()
            .map(|h| {
                PathBuf::from(h)
                    .join(".local")
                    .join("share")
                    .join("X20Ctl")
                    .join("community-identity.json")
            }),
    ];
    for path in targets.into_iter().flatten() {
        if let Some(parent) = path.parent() {
            let _ = fs::create_dir_all(parent);
        }
        if fs::write(&path, &raw).is_ok() {
            written.push(path.to_string_lossy().to_string());
        }
    }
    written
}

#[cfg(test)]
mod tests {
    use super::*;

    fn hex_to_32(hex: &str) -> [u8; 32] {
        let mut out = [0u8; 32];
        for i in 0..32 {
            out[i] = u8::from_str_radix(&hex[i * 2..i * 2 + 2], 16).unwrap();
        }
        out
    }

    #[test]
    fn matches_rfc6979_appendix_a25_p256_sha256_vector() {
        // Official RFC 6979 Section A.2.5 ECDSA P-256 / SHA-256 test vector
        let d_be = hex_to_32("C9AFA9D845BA75166B5C215767B1D6934E50C3DB36E89B127B8A622B120F6721");
        let expected_ux = hex_to_32("60FED4BA255A9D31C961EB74C6356D68C049B8923B61FA6CE669622E60F29FB6");
        let expected_uy = hex_to_32("7903FE1008B8BC99A41AE9E95628BC64F2F1B20C2D7E9F5177A3C294D4462299");
        let expected_r = hex_to_32("EFD48B2AACB6A8FD1140DD9CD45E81D69D2C877B56AAF991C34D0EA84EAF3716");
        let expected_s = hex_to_32("F7CB1C942D657C41D436C7A1B6E29F65F3E900DBB9AFF4064DC4AB2F843ACDA8");

        let d = u256_from_be(&d_be);
        let (pub_x, pub_y) = JacobianPoint::from_affine(GX, GY)
            .scalar_mul(d)
            .to_affine()
            .expect("valid public point");
        assert_eq!(u256_to_be(pub_x), expected_ux);
        assert_eq!(u256_to_be(pub_y), expected_uy);

        let sig = sign_p256_p1363(d, b"sample").expect("sign sample");
        assert_eq!(&sig[0..32], &expected_r);
        assert_eq!(&sig[32..64], &expected_s);
        assert!(verify_p256_p1363(pub_x, pub_y, b"sample", &sig));
        assert!(!verify_p256_p1363(pub_x, pub_y, b"tampered", &sig));
    }

    #[test]
    fn generates_p256_identity_derives_uid_and_verifies_worker_signature() {
        let priv_d = random_p256_scalar().unwrap();
        let (pub_x, pub_y) = JacobianPoint::from_affine(GX, GY)
            .scalar_mul(priv_d)
            .to_affine()
            .unwrap();
        let d_be = u256_to_be(priv_d);
        let x_be = u256_to_be(pub_x);
        let y_be = u256_to_be(pub_y);

        let pkcs8 = encode_pkcs8_p256(&d_be, &x_be, &y_be);
        let spki = encode_spki_p256(&x_be, &y_be);
        assert_eq!(spki.len(), 91);
        assert_eq!(decode_pkcs8_p256_scalar(&pkcs8).unwrap(), priv_d);

        let uid = derive_uid_from_spki(&spki);
        assert!(uid.starts_with("X20-"));
        assert_eq!(uid.len(), 13);

        let pkcs8_b64 = B64.encode(&pkcs8);
        let ts_ms = 1_765_000_000_000u64;
        let payload = r#"{"equippedBadge":"og-v0026"}"#;
        let sig_b64 =
            sign_worker_payload(&pkcs8_b64, &uid, ts_ms, "profile:update", payload).unwrap();
        let sig_bytes: [u8; 64] = B64.decode(&sig_b64).unwrap().try_into().unwrap();
        let expected_msg = format!("{uid}:{ts_ms}:profile:update:{payload}");
        assert!(verify_p256_p1363(pub_x, pub_y, expected_msg.as_bytes(), &sig_bytes));
    }

    #[test]
    fn pow_solver_finds_valid_zero_prefix_nonce() {
        let token = "test-token.sig";
        let nonce = solve_pow_challenge(token, 2).expect("pow solution");
        let digest = Sha256::digest(format!("{token}:{nonce}").as_bytes());
        assert_eq!(digest[0], 0);
    }
}
