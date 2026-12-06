// 主視窗：WebView2 直接掛在視窗上（CoreWebView2Controller），Windows 專屬的部分：
//   - 快捷鍵：Ctrl+1～5 切空間、Ctrl+K 搜尋、Ctrl+Shift+S 待機畫面、Ctrl+R／F5 重新整理、Ctrl+加號／減號／0 縮放（會記住）、
//     Alt+←／→ 上一頁、下一頁、F11 全螢幕
//   - 關掉視窗音樂照樣播：視窗只是收到通知區域；通知區域圖示的右鍵選單有待機畫面、各空間、結束
//   - 站外連結交給預設瀏覽器；下載（分享圖卡等）存到「下載」資料夾並在檔案總管標出來
//   - 記住視窗位置、大小、是否最大化與縮放比例
//   - 網站看得出自己在 App 裡：html 多一個 in-win-app class、User-Agent 多 SEKAICenterWin/版本（跟 Mac App 的 in-mac-app 同一招）
// 資料（登入、設定、離線下載的播放清單）在 %LOCALAPPDATA%\SEKAICenter\WebView2，App 專用、不會被瀏覽器清理或空間整理清掉。
using System.Diagnostics;
using System.Reflection;
using Microsoft.Web.WebView2.Core;

namespace SekaiCenter;

sealed class MainForm : Form
{
    static readonly string Ver = Assembly.GetExecutingAssembly().GetName().Version is { } v ? $"{v.Major}.{v.Minor}.{v.Build}" : "1.0.0";
    static readonly (string zh, string ja, string en, string path)[] Spaces =
    {
        ("今天", "今日", "Today", "/"),
        ("活動", "イベント", "Events", "/event"),
        ("圖鑑", "図鑑", "Database", "/db"),
        ("工具", "ツール", "Tools", "/tool"),
        ("我的", "マイページ", "Me", "/me"),
    };
    // 網站辨識：只在本站的最上層頁面加 class（iframe、站外登入頁不加）。這支在文件剛建立時就跑，那時 <html> 可能還沒有，所以等它出現
    const string Mark = "(function(){try{if(window.top!==window||!/(^|\\.)project-sekai-center\\.com$/.test(location.hostname))return;" +
        "var f=function(){document.documentElement.classList.add('in-win-app')};" +
        "if(document.documentElement)f();else new MutationObserver(function(m,o){if(document.documentElement){f();o.disconnect()}}).observe(document,{childList:true});" +
        "try{localStorage.setItem('sekai-in-win','1')}catch(e){}}catch(e){}})();";

    readonly Settings cfg = Settings.Load();
    readonly NotifyIcon tray;
    readonly string? smokeOut;
    string? pending;
    CoreWebView2Controller? ctl;
    CoreWebView2? web;
    bool quitting, fullScreen, smokeDone;
    FormWindowState preFullState;
    FormBorderStyle preFullBorder;

    public MainForm(string? startUrl, string? smokeOut)
    {
        pending = startUrl;
        this.smokeOut = smokeOut;
        Text = "SEKAI 中心";
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath) ?? SystemIcons.Application;
        MinimumSize = new Size(420, 520);
        BackColor = Color.FromArgb(0x14, 0x1d, 0x33);
        StartPosition = FormStartPosition.Manual;
        LoadBounds();
        tray = new NotifyIcon { Icon = Icon, Text = "SEKAI 中心", Visible = true, ContextMenuStrip = TrayMenu() };
        tray.MouseClick += (_, e) => { if (e.Button == MouseButtons.Left) ShowMain(); };
        tray.BalloonTipClicked += (_, _) => ShowMain();
    }

    // ---------- 視窗位置 ----------

    void LoadBounds()
    {
        var r = new Rectangle(cfg.X, cfg.Y, Math.Max(cfg.W, 420), Math.Max(cfg.H, 520));
        // 上次的位置還在某個螢幕裡才用（外接螢幕拔掉之後不要開在看不到的地方）
        if (cfg.X != int.MinValue && Screen.AllScreens.Any(s => s.WorkingArea.IntersectsWith(new Rectangle(r.X + 40, r.Y + 10, Math.Max(80, r.Width - 80), 40))))
            Bounds = r;
        else
        {
            var wa = Screen.PrimaryScreen?.WorkingArea ?? new Rectangle(0, 0, 1366, 768);
            var w = Math.Min(r.Width, wa.Width - 40); var h = Math.Min(r.Height, wa.Height - 40);
            Bounds = new Rectangle(wa.X + (wa.Width - w) / 2, wa.Y + (wa.Height - h) / 2, w, h);
        }
        if (cfg.Maximized) WindowState = FormWindowState.Maximized;
    }

    void SaveBounds()
    {
        if (fullScreen) return;
        var b = WindowState == FormWindowState.Normal ? Bounds : RestoreBounds;
        if (WindowState != FormWindowState.Minimized || b.Width > 0) { cfg.X = b.X; cfg.Y = b.Y; cfg.W = b.Width; cfg.H = b.Height; }
        cfg.Maximized = WindowState == FormWindowState.Maximized;
        cfg.Save();
    }

    // ---------- 啟動 WebView2 ----------

    protected override async void OnShown(EventArgs e)
    {
        base.OnShown(e);
        try { await InitWeb(); }
        catch (Exception ex) { Fail(ex); }
    }

    async Task InitWeb()
    {
        try { CoreWebView2Environment.GetAvailableBrowserVersionString(); }
        catch (WebView2RuntimeNotFoundException)
        {
            // 安裝程式會先裝好 WebView2；這裡是給免安裝版（zip）或被移除的情況
            WriteSmoke("no-webview2-runtime");
            var r = MessageBox.Show(this,
                Tx.L("這台電腦缺少 Microsoft Edge WebView2 執行階段，SEKAI 中心需要它才能顯示網頁。\n按「確定」到微軟官網下載（免費、約 2 MB），裝好再打開一次。",
                        "このパソコンには Microsoft Edge WebView2 ランタイムがありません。SEKAI 中心の表示に必要です。\n「OK」で Microsoft のサイトからダウンロードし（無料・約 2 MB）、インストール後にもう一度開いてください。",
                        "Microsoft Edge WebView2 Runtime is missing. SEKAI Center needs it to show web pages.\nClick OK to download it from Microsoft (free, about 2 MB), then open the app again."),
                "SEKAI 中心", MessageBoxButtons.OKCancel, MessageBoxIcon.Warning);
            if (r == DialogResult.OK) OpenExternal("https://go.microsoft.com/fwlink/p/?LinkId=2124703");
            Quit();
            return;
        }

        Directory.CreateDirectory(Paths.WebData);
        // 待機畫面、播放清單接下一首不會被「要先點一下才能出聲」擋住（Mac App 的 mediaTypesRequiringUserActionForPlayback = [] 同一件事）
        var opts = new CoreWebView2EnvironmentOptions("--autoplay-policy=no-user-gesture-required");
        var env = await CoreWebView2Environment.CreateAsync(null, Paths.WebData, opts);
        ctl = await env.CreateCoreWebView2ControllerAsync(Handle);
        ctl.DefaultBackgroundColor = BackColor;
        ctl.Bounds = ClientRectangle;
        ctl.IsVisible = true;
        web = ctl.CoreWebView2;

        var st = web.Settings;
        st.UserAgent = st.UserAgent + " SEKAICenterWin/" + Ver;
        st.IsStatusBarEnabled = false;
        st.AreDevToolsEnabled = true;
        st.IsZoomControlEnabled = true;
        await web.AddScriptToExecuteOnDocumentCreatedAsync(Mark);
        try { web.Profile.DefaultDownloadFolderPath = Paths.Downloads(); } catch (Exception) { }

        if (cfg.Zoom >= 0.5 && cfg.Zoom <= 3) ctl.ZoomFactor = cfg.Zoom;
        ctl.ZoomFactorChanged += (_, _) => { if (ctl != null) { cfg.Zoom = Math.Round(ctl.ZoomFactor, 2); cfg.Save(); } };   // Ctrl+滾輪縮放也記住
        ctl.AcceleratorKeyPressed += OnAcceleratorKey;

        web.DocumentTitleChanged += (_, _) =>
        {
            var t = (web.DocumentTitle ?? "").Trim();
            Text = t.Length == 0 || t.StartsWith("http", StringComparison.Ordinal) ? "SEKAI 中心" : t;
        };
        web.NavigationStarting += OnNavigationStarting;
        web.NewWindowRequested += OnNewWindow;
        web.NavigationCompleted += OnNavigationCompleted;
        web.DownloadStarting += OnDownloadStarting;
        web.ContainsFullScreenElementChanged += (_, _) => SetFullScreen(web.ContainsFullScreenElement);   // 待機畫面的全螢幕
        web.ProcessFailed += OnProcessFailed;

        web.Navigate(pending ?? Links.Site + "/?src=win");
        pending = null;
    }

    void Fail(Exception ex)
    {
        WriteSmoke("fail " + ex.GetType().Name + ": " + ex.Message);
        MessageBox.Show(this, Tx.L("SEKAI 中心打不開網頁引擎：", "Web エンジンを起動できませんでした：", "Couldn't start the web engine: ") + ex.Message,
            "SEKAI 中心", MessageBoxButtons.OK, MessageBoxIcon.Error);
    }

    void WriteSmoke(string line)
    {
        if (smokeOut == null || smokeDone) return;
        smokeDone = true;
        try { File.WriteAllText(smokeOut, line + Environment.NewLine); } catch (Exception) { }
    }

    // ---------- 網頁導覽 ----------

    void OnNavigationStarting(object? sender, CoreWebView2NavigationStartingEventArgs e)
    {
        if (!Uri.TryCreate(e.Uri, UriKind.Absolute, out var u)) return;
        var scheme = u.Scheme.ToLowerInvariant();
        if (scheme is "about" or "data" or "blob" or "javascript") return;
        if (scheme != "http" && scheme != "https")
        {
            // mailto:、discord:// 之類交給系統；sekaicenter:// 直接在這裡開
            e.Cancel = true;
            if (scheme == "sekaicenter") { var t = Links.FromArg(e.Uri); if (t != null) web?.Navigate(t); }
            else OpenExternal(e.Uri);
            return;
        }
        // 使用者在本站點了站外連結：用預設瀏覽器開。登入（Discord／Google）先點到 games.project-sekai-center.com（子網域算本站）再轉到登入頁；
        // 已經在登入頁（目前這頁不是本站）時點的連結也留在 App 裡，登入完才轉得回來
        if (e.IsUserInitiated && !e.IsRedirected && !Links.IsSiteHost(u.Host) && Links.IsSite(web?.Source))
        {
            e.Cancel = true;
            OpenExternal(e.Uri);
        }
    }

    // target=_blank／window.open：站內的在這個視窗開，站外的交給瀏覽器
    void OnNewWindow(object? sender, CoreWebView2NewWindowRequestedEventArgs e)
    {
        e.Handled = true;
        if (Links.IsSite(e.Uri)) web?.Navigate(e.Uri);
        else if (e.Uri.StartsWith("http", StringComparison.OrdinalIgnoreCase) || e.Uri.StartsWith("mailto:", StringComparison.OrdinalIgnoreCase)) OpenExternal(e.Uri);
    }

    // 連不上（沒網路、而且離線快取裡也沒有這頁）：給一頁說明＋重試，不要白畫面
    void OnNavigationCompleted(object? sender, CoreWebView2NavigationCompletedEventArgs e)
    {
        WriteSmoke((e.IsSuccess ? "ok" : "navfail " + e.WebErrorStatus) + " webview2=" + CoreWebView2Environment.GetAvailableBrowserVersionString() + " app=" + Ver);
        if (e.IsSuccess || web == null) return;
        if (e.WebErrorStatus is CoreWebView2WebErrorStatus.OperationCanceled or CoreWebView2WebErrorStatus.ConnectionAborted) return;
        var title = Tx.L("連不上 SEKAI 中心", "SEKAI 中心に接続できません", "Can't reach SEKAI Center");
        var msg = Tx.L("請確認網路連線，再按重試。", "ネットワーク接続を確認して、もう一度お試しください。", "Check your connection and try again.");
        var btn = Tx.L("重試", "再試行", "Try Again");
        web.NavigateToString("<!doctype html><meta charset=\"utf-8\"><meta name=\"color-scheme\" content=\"light dark\">" +
            "<body style=\"margin:0;height:100vh;display:grid;place-items:center;font:15px 'Segoe UI',system-ui,sans-serif;background:Canvas;color:CanvasText\">" +
            $"<div style=\"text-align:center\"><h2 style=\"margin:8px 0\">{title}</h2><p style=\"opacity:.7\">{msg}</p><p style=\"opacity:.5;font-size:12px\">{e.WebErrorStatus}</p>" +
            $"<button onclick=\"location.href='{Links.Site}/'\" style=\"font:inherit;padding:8px 22px;border-radius:999px;border:0;background:#0b8fa3;color:#fff\">{btn}</button></div>");
    }

    // 網頁的程序當掉（記憶體不夠等）：自動重載，不要留一片白；整個瀏覽器程序掉了就重開 App
    void OnProcessFailed(object? sender, CoreWebView2ProcessFailedEventArgs e)
    {
        if (e.ProcessFailedKind == CoreWebView2ProcessFailedKind.BrowserProcessExited) { BeginInvoke(() => { quitting = true; Application.Restart(); }); return; }
        if (e.ProcessFailedKind is CoreWebView2ProcessFailedKind.RenderProcessExited or CoreWebView2ProcessFailedKind.RenderProcessUnresponsive) web?.Reload();
    }

    // ---------- 下載 →「下載」資料夾，完成後在檔案總管標出來 ----------

    void OnDownloadStarting(object? sender, CoreWebView2DownloadStartingEventArgs e)
    {
        e.Handled = true;   // 不跳 Edge 的下載面板
        var op = e.DownloadOperation;
        op.StateChanged += (_, _) =>
        {
            if (op.State != CoreWebView2DownloadState.Completed) return;
            var path = op.ResultFilePath;
            try { Process.Start(new ProcessStartInfo("explorer.exe", $"/select,\"{path}\"") { UseShellExecute = false }); } catch (Exception) { }
        };
    }

    // ---------- 快捷鍵 ----------

    void OnAcceleratorKey(object? sender, CoreWebView2AcceleratorKeyPressedEventArgs e)
    {
        if (e.KeyEventKind != CoreWebView2KeyEventKind.KeyDown && e.KeyEventKind != CoreWebView2KeyEventKind.SystemKeyDown) return;
        var key = (Keys)e.VirtualKey;
        var mods = ModifierKeys;
        bool ctrl = mods.HasFlag(Keys.Control), shift = mods.HasFlag(Keys.Shift), alt = mods.HasFlag(Keys.Alt);
        bool handled = true;
        if (ctrl && !alt && !shift && key >= Keys.D1 && key <= Keys.D5) Go(Spaces[key - Keys.D1].path);
        else if (ctrl && !alt && !shift && key == Keys.K) OpenSearch();
        else if (ctrl && shift && !alt && key == Keys.S) Go("/?standby=1");
        else if ((ctrl && !alt && !shift && key == Keys.R) || (key == Keys.F5 && !alt)) web?.Reload();
        else if (ctrl && !alt && (key == Keys.Oemplus || key == Keys.Add)) Zoom(ZoomNow() + 0.1);
        else if (ctrl && !alt && (key == Keys.OemMinus || key == Keys.Subtract)) Zoom(ZoomNow() - 0.1);
        else if (ctrl && !alt && !shift && (key == Keys.D0 || key == Keys.NumPad0)) Zoom(1);
        else if (alt && !ctrl && key == Keys.Left) { if (web?.CanGoBack == true) web.GoBack(); }
        else if (alt && !ctrl && key == Keys.Right) { if (web?.CanGoForward == true) web.GoForward(); }
        else if (key == Keys.F11 && !ctrl && !alt) SetFullScreen(!fullScreen);
        else handled = false;
        if (handled) e.Handled = true;
    }

    double ZoomNow() => ctl?.ZoomFactor ?? 1;

    void Zoom(double z)
    {
        if (ctl == null) return;
        var v = Math.Min(3, Math.Max(0.5, Math.Round(z * 100) / 100));
        ctl.ZoomFactor = v;
        cfg.Zoom = v;
        cfg.Save();
    }

    // 站內的搜尋面板本來就是 Ctrl+K：照樣送一個 Ctrl+K 給網頁
    void OpenSearch()
    {
        ShowMain();
        _ = web?.ExecuteScriptAsync("document.dispatchEvent(new KeyboardEvent('keydown',{key:'k',code:'KeyK',ctrlKey:true,bubbles:true,cancelable:true}))");
    }

    void SetFullScreen(bool on)
    {
        if (on == fullScreen) return;
        fullScreen = on;
        if (on)
        {
            preFullState = WindowState; preFullBorder = FormBorderStyle;
            FormBorderStyle = FormBorderStyle.None;
            if (WindowState == FormWindowState.Maximized) WindowState = FormWindowState.Normal;   // 先還原再最大化，才會蓋住工作列
            WindowState = FormWindowState.Maximized;
        }
        else
        {
            FormBorderStyle = preFullBorder;
            WindowState = preFullState;
        }
    }

    // ---------- 開頁面、叫回視窗 ----------

    void Go(string path)
    {
        ShowMain();
        if (web != null) web.Navigate(Links.Site + path); else pending = Links.Site + path;
    }

    /// 第二次打開 App、點 sekaicenter:// 連結：叫回視窗，有網址就開過去
    public void OpenFromOutside(string url)
    {
        ShowMain();
        var t = string.IsNullOrWhiteSpace(url) ? null : Links.FromArg(url);
        if (t == null) return;
        if (web != null) web.Navigate(t); else pending = t;
    }

    void ShowMain()
    {
        if (!Visible) Show();
        if (WindowState == FormWindowState.Minimized) WindowState = cfg.Maximized ? FormWindowState.Maximized : FormWindowState.Normal;
        Activate();
        Native.SetForegroundWindow(Handle);
        ctl?.MoveFocus(CoreWebView2MoveFocusReason.Programmatic);
    }

    static void OpenExternal(string url)
    {
        try { Process.Start(new ProcessStartInfo(url) { UseShellExecute = true }); } catch (Exception) { }
    }

    // ---------- 通知區域圖示 ----------

    ContextMenuStrip TrayMenu()
    {
        var m = new ContextMenuStrip();
        m.Items.Add(Tx.L("待機畫面", "待機画面", "Standby"), null, (_, _) => Go("/?standby=1"));
        m.Items.Add(new ToolStripSeparator());
        foreach (var s in Spaces) { var path = s.path; m.Items.Add(Tx.L(s.zh, s.ja, s.en), null, (_, _) => Go(path)); }
        m.Items.Add(new ToolStripSeparator());
        var open = m.Items.Add(Tx.L("打開 SEKAI 中心", "SEKAI 中心を開く", "Open SEKAI Center"), null, (_, _) => ShowMain());
        if (open is ToolStripMenuItem oi) oi.Font = new Font(oi.Font, FontStyle.Bold);
        m.Items.Add(Tx.L("結束", "終了", "Quit"), null, (_, _) => Quit());
        return m;
    }

    void Quit()
    {
        quitting = true;
        Close();
    }

    // ---------- 視窗事件 ----------

    protected override void OnResize(EventArgs e)
    {
        base.OnResize(e);
        if (ctl != null && WindowState != FormWindowState.Minimized) ctl.Bounds = ClientRectangle;
    }

    protected override void OnMove(EventArgs e)
    {
        base.OnMove(e);
        ctl?.NotifyParentWindowPositionChanged();
    }

    protected override void OnActivated(EventArgs e)
    {
        base.OnActivated(e);
        ctl?.MoveFocus(CoreWebView2MoveFocusReason.Programmatic);
    }

    protected override void OnResizeEnd(EventArgs e)
    {
        base.OnResizeEnd(e);
        SaveBounds();
    }

    // 關視窗＝收到通知區域：正在播的歌、待機畫面都不會斷；通知區域圖示右鍵 →「結束」才是真的結束。
    // 登出、關機時照常結束。
    protected override void OnFormClosing(FormClosingEventArgs e)
    {
        SaveBounds();
        if (!quitting && e.CloseReason == CloseReason.UserClosing)
        {
            e.Cancel = true;
            if (fullScreen) SetFullScreen(false);
            Hide();
            if (!cfg.TrayTipShown)
            {
                cfg.TrayTipShown = true; cfg.Save();
                tray.ShowBalloonTip(6000, "SEKAI 中心",
                    Tx.L("還在背景執行，音樂照樣播。點這裡的圖示叫回視窗；按右鍵 →「結束」才會關掉。",
                            "バックグラウンドで動作中です（音楽はそのまま再生）。このアイコンをクリックで再表示、右クリック →「終了」で終了します。",
                            "Still running in the background, so music keeps playing. Click this icon to bring it back; right-click → Quit to exit."),
                    ToolTipIcon.Info);
            }
            return;
        }
        base.OnFormClosing(e);
    }

    protected override void OnFormClosed(FormClosedEventArgs e)
    {
        tray.Visible = false;
        tray.Dispose();
        try { ctl?.Close(); } catch (Exception) { }
        base.OnFormClosed(e);
    }
}
