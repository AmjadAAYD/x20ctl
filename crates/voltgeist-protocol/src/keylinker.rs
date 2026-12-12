use thiserror::Error;

pub const MAX_PACKET: usize = 20;
pub const FRAME_OVERHEAD: usize = 5;
pub const CRC_POLY: u8 = 0xEB;

pub const SEND_DATA_KEY: [u8; 15] = [
    51, 99, 157, 121, 242, 219, 162, 26, 170, 33, 139, 232, 116, 211, 88,
];

pub const SERIAL_KEY: [u8; 40] = [
    161, 82, 213, 163, 245, 137, 246, 143, 240, 157, 72, 147, 234, 52, 49, 186, 195, 77, 198, 235,
    73, 96, 216, 163, 218, 42, 83, 141, 244, 97, 24, 191, 174, 215, 111, 81, 228, 160, 217, 146,
];

const fn build_crc_table() -> [u8; 256] {
    let mut table = [0u8; 256];
    let mut value = 0usize;
    while value < 256 {
        let mut crc = value as u8;
        let mut bit = 0;
        while bit < 8 {
            if crc & 1 != 0 {
                crc = (crc >> 1) ^ CRC_POLY;
            } else {
                crc >>= 1;
            }
            bit += 1;
        }
        table[value] = crc;
        value += 1;
    }
    table
}

pub const CRC_TABLE: [u8; 256] = build_crc_table();

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
#[repr(u8)]
pub enum Op {
    ReadName = 0x90,
    ReadVidPidVersion = 0x91,
    HostGuid = 0x93,
    ReadButtonMode = 0x97,
    LoadButton = 0x98,
    Read3D = 0x9A,
    ReadPressGun = 0xA4,
    ReadTurbo = 0xA5,
    ReadSlideScreen = 0xA6,
    ReadMacro = 0xA7,
    TwoInOneState = 0xA8,
    HostMenu = 0xB0,
    HostStick = 0xB1,
    HostTrigger = 0xB2,
    HostMotor = 0xB3,
    HostTurbo = 0xB4,
    HostMacro = 0xB5,
    HostChangeKey = 0xB6,
    HostLighting = 0xB7,
    WriteStick = 0x31,
    WriteTrigger = 0x32,
    WriteMotor = 0x33,
    WriteTurbo = 0x34,
    WriteMacro = 0x35,
    WriteChangeKey = 0x36,
    WriteLighting = 0x37,
    Recover = 0x16,
    Response = 0x19,
    SetMode = 0x1D,
    NormalMode = 0x1E,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
#[repr(u8)]
pub enum MenuKind {
    Menu = 1,
    RemapSources = 3,
    MacroLimits = 6,
    RemapSelectList = 7,
}

#[derive(Debug, Error, PartialEq, Eq)]
pub enum ProtocolError {
    #[error("packet length {0} is smaller than frame overhead ({FRAME_OVERHEAD})")]
    PacketTooShort(usize),
    #[error("packet length {0} exceeds {MAX_PACKET}-byte cap")]
    PacketTooLong(usize),
    #[error("macro slot {0} must be 0..=7")]
    InvalidMacroSlot(u8),
    #[error("write blocked by OTA safety guard: opcode 0x{0:02X}")]
    UnsafeWriteBlocked(u8),
    #[error("invalid descriptor length: expected at least 10 bytes, got {0}")]
    InvalidDescriptorLength(usize),
    #[error("macro limits payload must have even length, got {0} bytes")]
    OddMacroLimitBytes(usize),
    #[error("invalid hex byte string: {0}")]
    InvalidHex(String),
}

pub fn crc8(data: &[u8]) -> u8 {
    let mut crc = 0u8;
    for &byte in data {
        crc = CRC_TABLE[(crc ^ byte) as usize];
    }
    crc
}

#[derive(Debug, Default)]
pub struct SerialCounter {
    n: u32,
}

impl SerialCounter {
    pub fn new() -> Self {
        Self { n: 0 }
    }

    pub fn next(&mut self) -> u8 {
        self.n += 1;
        let low = (self.n % 128) as u8;
        if self.n % 2 == 0 {
            low + 128
        } else {
            low
        }
    }
}

pub fn save_button_serial(slot: u8, counter: u8) -> u8 {
    let parity = counter & 1;
    (parity << 7) | ((slot & 0x0F) << 3) | (counter & 0x07)
}

pub fn host_length(payload_len: usize, counter: u8) -> u8 {
    if payload_len == 0 {
        5
    } else {
        ((counter & 0x07) << 5) | (((payload_len + FRAME_OVERHEAD) & 0x1F) as u8)
    }
}

pub fn plain_length(payload_len: usize) -> u8 {
    if payload_len == 0 {
        5
    } else {
        (payload_len + FRAME_OVERHEAD) as u8
    }
}

/// Exact Rust equivalent of CodeHelper.encrypt() / protocol.scramble().
pub fn scramble(packet: &[u8]) -> Result<Vec<u8>, ProtocolError> {
    if packet.len() < FRAME_OVERHEAD {
        return Err(ProtocolError::PacketTooShort(packet.len()));
    }
    if packet.len() > MAX_PACKET {
        return Err(ProtocolError::PacketTooLong(packet.len()));
    }

    let mut out = vec![0u8; packet.len()];
    let b2 = packet[2];
    let b3 = packet[3];
    let b2_plus_b3 = b2.wrapping_add(b3);

    out[0] = packet[0] ^ b2_plus_b3.wrapping_sub(154);
    out[1] = packet[1] ^ b2_plus_b3.wrapping_add(155);
    out[2] = b2.wrapping_sub(173) ^ b3;
    out[3] = b3.wrapping_add(191) ^ 219;

    for i in 4..(packet.len() - 1) {
        out[i] = packet[i] ^ b2_plus_b3.wrapping_sub(SEND_DATA_KEY[i - 4]);
    }
    out[packet.len() - 1] = packet[packet.len() - 1];

    let offset = ((out[3] & 2) as usize) * 10;
    for i in 0..packet.len() {
        out[i] ^= SERIAL_KEY[offset + i];
    }

    Ok(out)
}

/// Exact inverse of `scramble`, equivalent to CodeHelper.decode().
pub fn unscramble(packet: &[u8]) -> Result<Vec<u8>, ProtocolError> {
    if packet.len() < FRAME_OVERHEAD {
        return Err(ProtocolError::PacketTooShort(packet.len()));
    }
    if packet.len() > MAX_PACKET {
        return Err(ProtocolError::PacketTooLong(packet.len()));
    }

    let offset = if (packet[3] ^ SERIAL_KEY[3]) & 2 != 0 {
        20
    } else {
        0
    };

    let mut out: Vec<u8> = packet
        .iter()
        .enumerate()
        .map(|(i, &b)| b ^ SERIAL_KEY[offset + i])
        .collect();

    let b3 = (out[3] ^ 219).wrapping_sub(191);
    out[3] = b3;
    let b2 = (out[2] ^ b3).wrapping_add(173);
    out[2] = b2;

    let b2_plus_b3 = b2.wrapping_add(b3);
    out[1] ^= b2_plus_b3.wrapping_add(155);
    out[0] ^= b2_plus_b3.wrapping_sub(154);

    for i in 4..(packet.len() - 1) {
        out[i] ^= b2_plus_b3.wrapping_sub(SEND_DATA_KEY[i - 4]);
    }

    Ok(out)
}

/// Hard OTA Safety Guard. Never permits firmware upgrade / bootloader mode packets (`0x1D`)
/// or unverified configuration write opcodes through generic discovery writes.
pub fn validate_safe_write(opcode: u8, _payload: &[u8]) -> Result<(), ProtocolError> {
    if opcode == Op::SetMode as u8 {
        return Err(ProtocolError::UnsafeWriteBlocked(opcode));
    }

    match opcode {
        x if x == Op::WriteStick as u8
            || x == Op::WriteTrigger as u8
            || x == Op::WriteMotor as u8
            || x == Op::WriteTurbo as u8
            || x == Op::WriteMacro as u8
            || x == Op::WriteChangeKey as u8
            || x == Op::WriteLighting as u8 =>
        {
            Ok(())
        }
        other => Err(ProtocolError::UnsafeWriteBlocked(other)),
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Packet {
    pub opcode: u8,
    pub length: u8,
    pub serial: u8,
    pub nonce: u8,
    pub payload: Vec<u8>,
    pub crc: u8,
}

impl Packet {
    pub fn crc_valid(&self) -> bool {
        let mut body = Vec::with_capacity(4 + self.payload.len());
        body.push(self.opcode);
        body.push(self.length);
        body.push(self.serial);
        body.push(self.nonce);
        body.extend_from_slice(&self.payload);
        crc8(&body) == self.crc
    }

    pub fn declared_length(&self) -> u8 {
        self.length & 0x1F
    }

    pub fn parse(raw: &[u8], scrambled: bool) -> Result<Self, ProtocolError> {
        let data = if scrambled {
            unscramble(raw)?
        } else {
            if raw.len() < FRAME_OVERHEAD {
                return Err(ProtocolError::PacketTooShort(raw.len()));
            }
            raw.to_vec()
        };

        Ok(Self {
            opcode: data[0],
            length: data[1],
            serial: data[2],
            nonce: data[3],
            payload: data[4..data.len() - 1].to_vec(),
            crc: data[data.len() - 1],
        })
    }

    pub fn build(
        opcode: u8,
        payload: &[u8],
        serial: u8,
        length_field: Option<u8>,
        nonce: u8,
    ) -> Result<Vec<u8>, ProtocolError> {
        let len_byte = length_field.unwrap_or_else(|| plain_length(payload.len()));
        let mut body = Vec::with_capacity(4 + payload.len() + 1);
        body.push(opcode);
        body.push(len_byte);
        body.push(serial);
        body.push(nonce);
        body.extend_from_slice(payload);
        let crc = crc8(&body);
        body.push(crc);
        scramble(&body)
    }

    pub fn build_query(
        opcode: Op,
        index: u8,
        serial: u8,
        nonce: u8,
    ) -> Result<Vec<u8>, ProtocolError> {
        Self::build(opcode as u8, &[index], serial, None, nonce)
    }

    pub fn build_menu_query(
        position: u8,
        kind: MenuKind,
        serial: u8,
        nonce: u8,
    ) -> Result<Vec<u8>, ProtocolError> {
        Self::build(Op::HostMenu as u8, &[position, kind as u8], serial, None, nonce)
    }

    pub fn build_macro_write(
        payload: &[u8],
        slot: u8,
        chunk: u8,
        counter: u8,
        nonce: u8,
    ) -> Result<Vec<u8>, ProtocolError> {
        if slot > 7 {
            return Err(ProtocolError::InvalidMacroSlot(slot));
        }
        let length_field = ((slot & 0x07) << 5) | (((payload.len() + FRAME_OVERHEAD) & 0x1F) as u8);
        let serial = save_button_serial(chunk, counter);
        Self::build(Op::WriteMacro as u8, payload, serial, Some(length_field), nonce)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const APP_CRC_SAMPLE: &[(usize, u8)] = &[
        (0, 0),
        (1, 121),
        (2, 242),
        (3, 139),
        (15, 222),
        (32, 79),
        (64, 158),
        (128, 235),
        (200, 19),
        (255, 40),
    ];

    #[test]
    fn crc_table_matches_app_reference() {
        for &(idx, expected) in APP_CRC_SAMPLE {
            assert_eq!(CRC_TABLE[idx], expected, "CRC_TABLE[{idx}] mismatch");
        }
        // Check linearity property of true CRC-8 table: T[a ^ b] == T[a] ^ T[b]
        for a in [0x01u8, 0x13, 0x7A, 0xB0, 0xEB] {
            for b in [0x04u8, 0x29, 0x91, 0xF2] {
                assert_eq!(CRC_TABLE[(a ^ b) as usize], CRC_TABLE[a as usize] ^ CRC_TABLE[b as usize]);
            }
        }
    }

    #[test]
    fn scramble_unscramble_round_trips_both_halves() {
        for nonce in [0x00u8, 0x01, 0x02, 0x42, 0x7F, 0xFE, 0xFF] {
            let pkt = Packet::build(
                Op::HostMenu as u8,
                &[0x00, MenuKind::Menu as u8],
                1,
                None,
                nonce,
            )
            .expect("build menu query");

            let parsed = Packet::parse(&pkt, true).expect("parse menu query");
            assert_eq!(parsed.opcode, Op::HostMenu as u8);
            assert_eq!(parsed.length, 7);
            assert_eq!(parsed.serial, 1);
            assert_eq!(parsed.nonce, nonce);
            assert_eq!(parsed.payload, vec![0x00, 0x01]);
            assert!(parsed.crc_valid(), "CRC should validate for nonce {nonce:#x}");
        }
    }

    #[test]
    fn serial_counter_alternates_high_bit() {
        let mut sc = SerialCounter::new();
        assert_eq!(sc.next(), 1);
        assert_eq!(sc.next(), 130);
        assert_eq!(sc.next(), 3);
        assert_eq!(sc.next(), 132);
    }

    #[test]
    fn macro_write_rejects_invalid_slot_and_packs_header() {
        assert_eq!(
            Packet::build_macro_write(&[1, 2], 8, 0, 1, 0x10),
            Err(ProtocolError::InvalidMacroSlot(8))
        );
        let raw = Packet::build_macro_write(&[0xAA, 0xBB], 3, 2, 1, 0x55).unwrap();
        let decoded = Packet::parse(&raw, true).unwrap();
        assert_eq!(decoded.opcode, Op::WriteMacro as u8);
        assert_eq!(decoded.length, (3 << 5) | 7);
        assert_eq!(decoded.serial, save_button_serial(2, 1));
        assert!(decoded.crc_valid());
    }

    #[test]
    fn golden_packets_match_python_protocol_byte_for_byte() {
        assert_eq!(crc8(&[0xB0, 0x07, 0x01, 0x42, 0x00, 0x01]), 0x99);
        let pkt_42 = Packet::build_menu_query(0, MenuKind::Menu, 1, 0x42).unwrap();
        let pkt_03 = Packet::build_menu_query(0, MenuKind::Menu, 1, 0x03).unwrap();
        assert_eq!(pkt_42, vec![0x50, 0xb9, 0xce, 0x79, 0xca, 0xcb, 0xca]);
        assert_eq!(pkt_03, vec![0x7b, 0xca, 0x82, 0xba, 0x24, 0x29, 0x76]);
    }

    #[test]
    fn ota_safety_guard_blocks_set_mode_and_unknown_writes() {
        assert_eq!(
            validate_safe_write(Op::SetMode as u8, &[0x02, 0xDF, 0xAB]),
            Err(ProtocolError::UnsafeWriteBlocked(Op::SetMode as u8))
        );
        assert_eq!(
            validate_safe_write(0x99, &[]),
            Err(ProtocolError::UnsafeWriteBlocked(0x99))
        );
        assert!(validate_safe_write(Op::WriteStick as u8, &[0x00]).is_ok());
        assert!(validate_safe_write(Op::WriteLighting as u8, &[0x00]).is_ok());
    }
}
