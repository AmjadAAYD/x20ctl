using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Controls.Primitives;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using Microsoft.Win32;
using X20Ctl.Zone.Community;

namespace X20Ctl.Product.Community;

public sealed class CreatorProfileDialog : Grid
{
    private readonly CommunityClient _client;
    private IReadOnlyDictionary<string, BadgeDef> _badgeCatalog;
    private readonly bool _ogWindowOpen;
    private CreatorProfile? _profile;
    private CreatorStats? _stats;
    private bool _statsFetchStarted;
    private AnimatedMediaView? _pfpView;
    private readonly TextBlock _statusText = Kit.Text("", 12, "DS.TextSoft");

    public CreatorProfile? CurrentProfile => _profile;

    public event Action<CreatorProfile>? ProfileUpdated;
    public event Action? CloseRequested;

    public CreatorProfileDialog(
        CommunityClient client,
        CreatorProfile? existingProfile,
        IReadOnlyDictionary<string, BadgeDef> badgeCatalog,
        bool ogWindowOpen,
        CreatorStats? stats = null)
    {
        _client = client;
        _profile = existingProfile;
        _badgeCatalog = badgeCatalog;
        _ogWindowOpen = ogWindowOpen;
        _stats = stats;

        Background = new SolidColorBrush(Color.FromArgb(205, 3, 6, 16));
        MouseLeftButtonDown += (_, e) => { if (e.OriginalSource == this) CloseRequested?.Invoke(); };
        BuildContent();

        if (_profile != null && _stats == null)
            _ = LoadStatsInBackgroundAsync(_profile.Uid);
    }

    public void SetStats(CreatorStats? stats)
    {
        _stats = stats;
        BuildContent();
    }

    public async Task<bool> UploadAvatarBytesAsync(byte[] bytes, string declaredType = "image")
    {
        bool isGif = string.Equals(declaredType, "gif", StringComparison.OrdinalIgnoreCase)
            || (bytes.Length >= 4 && bytes[0] == 'G' && bytes[1] == 'I' && bytes[2] == 'F' && bytes[3] == '8');
        bool canGif = _profile != null && (_profile.CanUseGifPfp || _profile.IsOwner || _profile.IsSupporter);
        if (isGif && !canGif)
        {
            _statusText.Text = "Animated GIF avatars are exclusive to Supporters and Verified Owners.";
            return false;
        }

        _statusText.Text = "Preparing and uploading avatar...";
        bytes = await Task.Run(() => NormalizeAvatarBytes(bytes, isGif));
        var res = await _client.UpdateProfileAsync(pfpBytes: bytes, pfpDeclaredType: isGif ? "gif" : "image");
        if (res.Ok && res.Data != null)
        {
            _profile = res.Data;
            _pfpView?.LoadBytes(bytes);
            _statusText.Text = "Avatar updated.";
            ProfileUpdated?.Invoke(res.Data);
            return true;
        }
        _statusText.Text = res.Error ?? "Avatar upload failed.";
        return false;
    }

    private static byte[] NormalizeAvatarBytes(byte[] rawBytes, bool isGif)
    {
        const int maxDim = 64;
        const int maxFrames = 40;
        const int maxBytes = 900_000;
        try
        {
            using var ms = new MemoryStream(rawBytes);
            if (!isGif)
            {
                var dec = new PngBitmapDecoder(ms, BitmapCreateOptions.PreservePixelFormat, BitmapCacheOption.OnLoad);
                if (dec.Frames.Count == 0) return rawBytes;
                var frame = dec.Frames[0];
                if (frame.PixelWidth <= maxDim && frame.PixelHeight <= maxDim && rawBytes.Length <= maxBytes)
                    return rawBytes;
                double scale = Math.Min((double)maxDim / frame.PixelWidth, (double)maxDim / frame.PixelHeight);
                int w = Math.Max(1, (int)Math.Round(frame.PixelWidth * scale));
                int h = Math.Max(1, (int)Math.Round(frame.PixelHeight * scale));
                var scaled = RenderScaledFrame(frame, w, h);
                var enc = new PngBitmapEncoder();
                enc.Frames.Add(BitmapFrame.Create(scaled));
                using var outMs = new MemoryStream();
                enc.Save(outMs);
                return outMs.ToArray();
            }

            var gifDec = new GifBitmapDecoder(ms, BitmapCreateOptions.PreservePixelFormat, BitmapCacheOption.OnLoad);
            if (gifDec.Frames.Count == 0) return rawBytes;
            int srcW = gifDec.Frames[0].PixelWidth;
            int srcH = gifDec.Frames[0].PixelHeight;
            if (srcW <= maxDim && srcH <= maxDim && gifDec.Frames.Count <= maxFrames && rawBytes.Length <= maxBytes)
                return rawBytes;

            double gScale = Math.Min(1.0, Math.Min((double)maxDim / Math.Max(1, srcW), (double)maxDim / Math.Max(1, srcH)));
            int dstW = Math.Max(1, (int)Math.Round(srcW * gScale));
            int dstH = Math.Max(1, (int)Math.Round(srcH * gScale));
            int count = gifDec.Frames.Count;
            int step = Math.Max(1, (int)Math.Ceiling(count / (double)maxFrames));

            var gifEnc = new GifBitmapEncoder();
            for (int i = 0; i < count && gifEnc.Frames.Count < maxFrames; i += step)
            {
                var scaled = RenderScaledFrame(gifDec.Frames[i], dstW, dstH);
                gifEnc.Frames.Add(BitmapFrame.Create(scaled));
            }
            using var gifOut = new MemoryStream();
            gifEnc.Save(gifOut);
            return gifOut.ToArray();
        }
        catch
        {
            return rawBytes;
        }
    }

    private static BitmapSource RenderScaledFrame(BitmapSource source, int width, int height)
    {
        var dv = new DrawingVisual();
        using (var dc = dv.RenderOpen())
        {
            dc.DrawImage(source, new Rect(0, 0, width, height));
        }
        var rtb = new RenderTargetBitmap(width, height, 96, 96, PixelFormats.Pbgra32);
        rtb.Render(dv);
        rtb.Freeze();
        return rtb;
    }

    public async Task EquipBadgeAsync(string badgeId)
    {
        var res = await _client.UpdateProfileAsync(equippedBadge: badgeId);
        if (res.Ok && res.Data != null)
        {
            _profile = res.Data;
            _statusText.Text = string.IsNullOrEmpty(badgeId)
                ? "Active flair cleared."
                : $"Equipped flair: {(_badgeCatalog.TryGetValue(badgeId, out var d) ? d.Name : badgeId)}";
            ProfileUpdated?.Invoke(res.Data);
            BuildContent();
        }
        else
        {
            _statusText.Text = res.Error ?? "Could not update flair.";
        }
    }

    private async Task LoadStatsInBackgroundAsync(string uid)
    {
        if (_statsFetchStarted) return;
        _statsFetchStarted = true;
        var res = await _client.GetProfileWithStatsAsync(uid);
        if (res.Ok)
        {
            await Dispatcher.InvokeAsync(() =>
            {
                _profile = res.Data.Creator;
                _stats = res.Data.Stats;
                if (res.Data.Badges.Count > 0)
                {
                    var dict = new Dictionary<string, BadgeDef>(StringComparer.OrdinalIgnoreCase);
                    foreach (var b in res.Data.Badges) dict[b.Id] = b;
                    _badgeCatalog = dict;
                }
                BuildContent();
            });
        }
    }

    private void BuildContent()
    {
        if (_statusText.Parent is Panel oldStatusParent)
            oldStatusParent.Children.Remove(_statusText);
        Children.Clear();
        var card = new Border
        {
            Width = 680,
            MaxHeight = 740,
            VerticalAlignment = VerticalAlignment.Center,
            HorizontalAlignment = HorizontalAlignment.Center,
            CornerRadius = new CornerRadius(10),
            BorderThickness = new Thickness(1),
            BorderBrush = new SolidColorBrush(CommunityUI.BorderSubtle),
            Background = new SolidColorBrush(CommunityUI.BgCard),
            Padding = new Thickness(22)
        };

        var root = new StackPanel();
        var header = new DockPanel { Margin = new Thickness(0, 0, 0, 12) };
        var closeBtn = CommunityUI.RectButton("Close", RectBtnKind.Secondary, 30, 11.5);
        closeBtn.Click += (_, _) => CloseRequested?.Invoke();
        DockPanel.SetDock(closeBtn, Dock.Right);
        header.Children.Add(closeBtn);
        header.Children.Add(Kit.Text(_profile == null ? "Creator Account" : "Creator Achievements & Flair", 18, "DS.Text", FontWeights.Bold));
        root.Children.Add(header);

        var uidRow = new DockPanel { Margin = new Thickness(0, 0, 0, 12) };
        var copyUidBtn = CommunityUI.RectButton("Copy UID", RectBtnKind.Ghost, 24, 11);
        copyUidBtn.Click += (_, _) => { Clipboard.SetText(_client.Identity.Uid); _statusText.Text = $"Copied {_client.Identity.Uid}"; };
        DockPanel.SetDock(copyUidBtn, Dock.Right);
        uidRow.Children.Add(copyUidBtn);
        uidRow.Children.Add(Kit.Text($"Device User ID: {_client.Identity.Uid}", 12, "DS.TextMuted").Also(t => t.VerticalAlignment = VerticalAlignment.Center));
        root.Children.Add(uidRow);

        if (_profile == null)
        {
            if (_ogWindowOpen)
            {
                root.Children.Add(new Border
                {
                    Background = new SolidColorBrush(Color.FromArgb(45, 255, 122, 24)),
                    BorderBrush = new SolidColorBrush(BadgeChip.OwnerOrange),
                    BorderThickness = new Thickness(1),
                    CornerRadius = new CornerRadius(6),
                    Padding = new Thickness(12, 8, 12, 8),
                    Margin = new Thickness(0, 0, 0, 12),
                    Child = Kit.Text("OG V0.026 launch badge is active for new creators.", 12, "DS.Text", FontWeights.SemiBold).Also(t => t.TextWrapping = TextWrapping.Wrap)
                });
            }

            var handleBox = CommunityUI.RectInput("", 36);
            handleBox.Margin = new Thickness(0, 4, 0, 10);

            var ownerPassPanel = new StackPanel { Visibility = Visibility.Collapsed, Margin = new Thickness(0, 0, 0, 10) };
            var ownerPassBox = new PasswordBox
            {
                Height = 34,
                Padding = new Thickness(10, 6, 10, 6),
                FontSize = 13,
                Foreground = Brushes.White,
                Background = new SolidColorBrush(CommunityUI.BgInput),
                BorderBrush = new SolidColorBrush(BadgeChip.OwnerOrange),
                BorderThickness = new Thickness(1),
            };
            ownerPassPanel.Children.Add(Kit.Text("Owner Passphrase (required to claim reserved handle)", 11.5, "DS.Warn").Also(t => t.Margin = new Thickness(0, 0, 0, 4)));
            ownerPassPanel.Children.Add(ownerPassBox);

            handleBox.TextChanged += (_, _) =>
            {
                string low = handleBox.Text.Trim().ToLowerInvariant();
                bool looksReserved = low.Contains("amjad") || low.Contains("x20admin") || low is "admin" or "owner";
                ownerPassPanel.Visibility = looksReserved ? Visibility.Visible : Visibility.Collapsed;
            };

            var claimBtn = CommunityUI.RectButton("Claim Handle & Join", RectBtnKind.Primary, 38, 13);
            claimBtn.Click += async (_, _) =>
            {
                claimBtn.IsEnabled = false;
                _statusText.Text = "Verifying identity with X20ADMIN...";
                string? pass = string.IsNullOrWhiteSpace(ownerPassBox.Password) ? null : ownerPassBox.Password;
                var res = await _client.RegisterProfileAsync(handleBox.Text.Trim(), pass);
                claimBtn.IsEnabled = true;
                if (res.Ok && res.Data != null)
                {
                    _profile = res.Data;
                    _statusText.Text = $"Registered as {res.Data.Handle}!";
                    ProfileUpdated?.Invoke(res.Data);
                    BuildContent();
                    _ = LoadStatsInBackgroundAsync(res.Data.Uid);
                }
                else
                {
                    if ((res.Error ?? "").Contains("reserved", StringComparison.OrdinalIgnoreCase))
                        ownerPassPanel.Visibility = Visibility.Visible;
                    _statusText.Text = res.Error ?? "Registration failed.";
                }
            };
            root.Children.Add(Kit.Text("Unique Handle (3-20 chars)", 12.5, "DS.TextSoft"));
            root.Children.Add(handleBox);
            root.Children.Add(ownerPassPanel);
            root.Children.Add(claimBtn);

            var restoreBox = CommunityUI.RectInput("", 34);
            restoreBox.Margin = new Thickness(0, 8, 0, 6);
            var restoreBtn = CommunityUI.RectButton("Restore Recovery Key", RectBtnKind.Secondary, 32, 12);
            restoreBtn.Click += (_, _) =>
            {
                try
                {
                    var restored = CommunityIdentity.RestoreFromRecoveryKey(restoreBox.Text.Trim(), CommunityIdentity.GetDefaultPath());
                    _statusText.Text = $"Restored identity {restored.Uid}. Reopen X20CTL Community to load profile.";
                }
                catch (Exception ex)
                {
                    _statusText.Text = ex.Message;
                }
            };
            root.Children.Add(new Expander
            {
                Header = "Recover existing key (X20K1...)",
                Margin = new Thickness(0, 12, 0, 0),
                Foreground = DS.Brush("DS.TextSoft"),
                Content = new StackPanel { Children = { restoreBox, restoreBtn } }
            });
        }
        else
        {
            var topRow = new StackPanel { Orientation = Orientation.Horizontal, Margin = new Thickness(0, 0, 0, 14) };
            var pfpView = new AnimatedMediaView(60, 60, pixelArt: false, cornerRadius: 8) { Margin = new Thickness(0, 0, 14, 0) };
            _pfpView = pfpView;
            pfpView.SetPlaceholder(_profile.Handle[..Math.Min(2, _profile.Handle.Length)].ToUpperInvariant(), BadgeChip.OwnerOrange);
            if (!string.IsNullOrEmpty(_profile.PfpUrl))
            {
                _ = Task.Run(async () =>
                {
                    var bytes = await _client.DownloadAssetAsync(_profile.PfpUrl);
                    if (bytes != null)
                        pfpView.Dispatcher.Invoke(() => pfpView.LoadBytes(bytes));
                });
            }
            topRow.Children.Add(pfpView);

            var info = new StackPanel { VerticalAlignment = VerticalAlignment.Center };
            var hRow = new StackPanel { Orientation = Orientation.Horizontal };
            hRow.Children.Add(Kit.Text(_profile.Handle, 17, "DS.Text", FontWeights.Bold).Also(t => t.VerticalAlignment = VerticalAlignment.Center));
            var flair = BadgeChip.CreateFlair(_profile, _badgeCatalog);
            if (flair != null) hRow.Children.Add(flair);
            info.Children.Add(hRow);

            int uploadsCount = _stats?.ApprovedCount ?? _profile.ApprovedCount;
            info.Children.Add(Kit.Text(
                $"Uploads {uploadsCount}  |  Installs {_profile.InstallsReceived}  |  Karma {_profile.Karma}  |  Watchers {_profile.WatchersCount}",
                12,
                "DS.TextSoft").Also(t => t.Margin = new Thickness(0, 3, 0, 6)));

            var btnRow = new StackPanel { Orientation = Orientation.Horizontal };
            bool canGif = _profile.CanUseGifPfp || _profile.IsOwner || _profile.IsSupporter;
            var uploadPfpBtn = CommunityUI.RectButton(
                canGif ? "Upload 64x64 Avatar (PNG / GIF)" : "Upload 64x64 Avatar (PNG)",
                RectBtnKind.Secondary,
                28,
                11.5);
            uploadPfpBtn.Tag = "profile:uploadpfp";
            uploadPfpBtn.Margin = new Thickness(0, 0, 8, 0);
            uploadPfpBtn.Click += async (_, _) =>
            {
                var dlg = new OpenFileDialog
                {
                    Filter = canGif
                        ? "PNG or Animated GIF (*.png;*.gif)|*.png;*.gif"
                        : "Static PNG (*.png)|*.png",
                    Title = canGif
                        ? "Choose 64x64 PNG or Animated GIF Avatar"
                        : "Choose 64x64 PNG Avatar (GIF unlocked for Supporters)"
                };
                if (dlg.ShowDialog() != true) return;
                var bytes = await File.ReadAllBytesAsync(dlg.FileName);
                var declared = dlg.FileName.EndsWith(".gif", StringComparison.OrdinalIgnoreCase) ? "gif" : "image";
                await UploadAvatarBytesAsync(bytes, declared);
            };
            btnRow.Children.Add(uploadPfpBtn);

            var copyRecBtn = CommunityUI.RectButton("Copy Recovery Key", RectBtnKind.Secondary, 28, 11.5);
            copyRecBtn.Click += (_, _) =>
            {
                Clipboard.SetText(_client.Identity.ExportRecoveryKey());
                _statusText.Text = "Recovery Key copied! Keep it private to restore your handle on another PC.";
            };
            btnRow.Children.Add(copyRecBtn);

            info.Children.Add(btnRow);
            topRow.Children.Add(info);
            root.Children.Add(topRow);

            // Reddit Active Flair Preview Strip
            var flairStrip = new DockPanel();
            if (!string.IsNullOrEmpty(_profile.EquippedBadge))
            {
                var clearFlairBtn = CommunityUI.RectButton("Unequip Flair", RectBtnKind.Ghost, 26, 11);
                clearFlairBtn.Click += async (_, _) => await EquipBadgeAsync("");
                DockPanel.SetDock(clearFlairBtn, Dock.Right);
                flairStrip.Children.Add(clearFlairBtn);
            }
            var flairPreview = new StackPanel { Orientation = Orientation.Horizontal, VerticalAlignment = VerticalAlignment.Center };
            flairPreview.Children.Add(Kit.Text("Active User Flair: ", 12, "DS.TextSoft", FontWeights.SemiBold).Also(t => t.VerticalAlignment = VerticalAlignment.Center));
            flairPreview.Children.Add(Kit.Text($"@{_profile.Handle}", 12.5, "DS.Text", FontWeights.Bold).Also(t => t.VerticalAlignment = VerticalAlignment.Center));
            if (flair != null)
            {
                var flairClone = BadgeChip.CreateFlair(_profile, _badgeCatalog, compact: true);
                if (flairClone != null) flairPreview.Children.Add(flairClone);
            }
            else
            {
                flairPreview.Children.Add(Kit.Text("  None equipped", 11.5, "DS.TextMuted").Also(t => t.VerticalAlignment = VerticalAlignment.Center));
            }
            flairStrip.Children.Add(flairPreview);
            root.Children.Add(CommunityUI.CardSurface(flairStrip, new Thickness(12, 8, 12, 8)).Also(b => b.Margin = new Thickness(0, 0, 0, 10)));

            // Tier & Badge Perks Strip
            var roleCol = ParseHexColor(_profile.RoleColor, Color.FromRgb(226, 232, 240));
            var perksRow = new WrapPanel { VerticalAlignment = VerticalAlignment.Center };
            perksRow.Children.Add(CommunityUI.SquareTag(
                $"ROLE: {_profile.RoleTitle.ToUpperInvariant()}",
                roleCol,
                Color.FromArgb(45, roleCol.R, roleCol.G, roleCol.B),
                roleCol));
            perksRow.Children.Add(CommunityUI.SquareTag(
                canGif ? "GIF AVATAR: UNLOCKED" : "GIF AVATAR: SUPPORTER ONLY",
                canGif ? Color.FromRgb(134, 239, 172) : Color.FromRgb(148, 163, 184)));
            perksRow.Children.Add(CommunityUI.SquareTag(
                _profile.InstantApproval ? "SUBMISSIONS: INSTANT & UNLIMITED" : "SUBMISSIONS: REVIEW QUEUE",
                _profile.InstantApproval ? Color.FromRgb(253, 230, 138) : Color.FromRgb(148, 163, 184)));
            perksRow.Children.Add(CommunityUI.SquareTag("CHAT COLOR: ACTIVE", roleCol));
            root.Children.Add(CommunityUI.CardSurface(perksRow, new Thickness(12, 8, 12, 8)).Also(b => b.Margin = new Thickness(0, 0, 0, 14)));

            // Unlocked & Locked Achievements Showcase with Filter Bar
            var unlockedSet = new HashSet<string>(_profile.Badges, StringComparer.OrdinalIgnoreCase);
            var unlockedDefs = new List<BadgeDef>();
            foreach (var bid in _profile.Badges)
            {
                if (_badgeCatalog.TryGetValue(bid, out var d)) unlockedDefs.Add(d);
                else unlockedDefs.Add(new BadgeDef { Id = bid, Name = bid, Description = "Earned achievement." });
            }
            var lockedDefs = _badgeCatalog.Values
                .Where(d => !unlockedSet.Contains(d.Id) && !string.Equals(d.Mode, "owner", StringComparison.OrdinalIgnoreCase))
                .ToList();

            var filterBar = new StackPanel { Orientation = Orientation.Horizontal, Margin = new Thickness(0, 0, 0, 12) };
            var achHost = new StackPanel();
            string activeAchFilter = "all";

            void RenderAchievements()
            {
                filterBar.Children.Clear();
                foreach (var (fk, fl) in new (string, string)[]
                {
                    ("all", $"All ({unlockedDefs.Count + lockedDefs.Count})"),
                    ("unlocked", $"Unlocked ({unlockedDefs.Count})"),
                    ("locked", $"Locked ({lockedDefs.Count})"),
                    ("rare", "Mythic & Legendary")
                })
                {
                    var key = fk;
                    var fb = CommunityUI.RectButton(fl, activeAchFilter == key ? RectBtnKind.Primary : RectBtnKind.Secondary, 28, 11.5);
                    fb.Tag = $"achfilter:{key}";
                    fb.Margin = new Thickness(0, 0, 6, 0);
                    fb.Click += (_, _) => { activeAchFilter = key; RenderAchievements(); };
                    filterBar.Children.Add(fb);
                }

                achHost.Children.Clear();
                static bool IsHighRarity(BadgeDef d) =>
                    string.Equals(d.Rarity, "mythic", StringComparison.OrdinalIgnoreCase)
                    || string.Equals(d.Rarity, "legendary", StringComparison.OrdinalIgnoreCase);

                var showUnlocked = activeAchFilter switch
                {
                    "locked" => new List<BadgeDef>(),
                    "rare" => unlockedDefs.Where(IsHighRarity).ToList(),
                    _ => unlockedDefs
                };
                var showLocked = activeAchFilter switch
                {
                    "unlocked" => new List<BadgeDef>(),
                    "rare" => lockedDefs.Where(IsHighRarity).ToList(),
                    _ => lockedDefs
                };

                if (showUnlocked.Count > 0)
                {
                    achHost.Children.Add(Kit.Text($"Unlocked Achievements ({showUnlocked.Count})", 13, "DS.Text", FontWeights.Bold).Also(t => t.Margin = new Thickness(0, 0, 0, 8)));
                    var unlockedGrid = new UniformGrid { Columns = 2, Margin = new Thickness(-4, 0, -4, 14) };
                    foreach (var def in showUnlocked)
                    {
                        bool isEq = string.Equals(_profile.EquippedBadge, def.Id, StringComparison.OrdinalIgnoreCase);
                        var ac = BadgeChip.CreateAchievementCard(def, unlocked: true, equipped: isEq, _stats, EquipBadgeAsync);
                        ac.Margin = new Thickness(4);
                        unlockedGrid.Children.Add(ac);
                    }
                    achHost.Children.Add(unlockedGrid);
                }
                if (showLocked.Count > 0)
                {
                    achHost.Children.Add(Kit.Text($"Locked Achievements ({showLocked.Count})", 13, "DS.TextSoft", FontWeights.Bold).Also(t => t.Margin = new Thickness(0, 0, 0, 8)));
                    var lockedGrid = new UniformGrid { Columns = 2, Margin = new Thickness(-4, 0, -4, 10) };
                    foreach (var def in showLocked)
                    {
                        var lc = BadgeChip.CreateAchievementCard(def, unlocked: false, equipped: false, _stats, null);
                        lc.Margin = new Thickness(4);
                        lockedGrid.Children.Add(lc);
                    }
                    achHost.Children.Add(lockedGrid);
                }
            }

            RenderAchievements();
            root.Children.Add(filterBar);
            root.Children.Add(achHost);
        }

        _statusText.Margin = new Thickness(0, 10, 0, 0);
        _statusText.TextWrapping = TextWrapping.Wrap;
        root.Children.Add(_statusText);

        card.Child = new ScrollViewer { Content = root, VerticalScrollBarVisibility = ScrollBarVisibility.Auto, Padding = new Thickness(0, 0, 4, 0) };
        CommunityUI.AnimateModalIn(card);
        Children.Add(card);
    }

    private static Color ParseHexColor(string? hex, Color fallback)
    {
        if (string.IsNullOrWhiteSpace(hex)) return fallback;
        string s = hex.Trim().TrimStart('#');
        if (s.Length == 6 && uint.TryParse(s, System.Globalization.NumberStyles.HexNumber, System.Globalization.CultureInfo.InvariantCulture, out uint rgb))
            return Color.FromRgb((byte)((rgb >> 16) & 0xFF), (byte)((rgb >> 8) & 0xFF), (byte)(rgb & 0xFF));
        return fallback;
    }
}
