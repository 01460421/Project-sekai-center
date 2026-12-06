// SEKAI 中心 Mac App：AppKit 原生視窗＋WKWebView，打開就是 https://project-sekai-center.com/ 。
// App 本身沒有網站內容，網站更新時不用重新發版。Mac 專屬的部分：
//   - 原生選單列與快捷鍵（⌘1～5 切空間、⌘K 搜尋、⇧⌘S 待機畫面、⌘R 重新整理、⌘＋／－ 縮放、⌘[ ⌘] 上下頁）
//   - 關掉視窗音樂照樣播（App 留在 Dock，點 Dock 圖示叫回來）；Dock 圖示右鍵選單直達各空間
//   - 站外連結交給預設瀏覽器；下載（分享圖卡等）存到「下載」資料夾並在 Finder 標出來
//   - 雙指左右滑上一頁／下一頁、記住視窗位置大小與縮放比例
//   - sekaicenter:// 網址直接開到 App 裡對應的頁面（例如 sekaicenter://db/songs）
// 離線播放清單（js/offline.js＋sw.js）：macOS 的 WKWebView 本來就能用 Service Worker，不需要 App-Bound Domains。
//   WebKit 原始碼裡 ENABLE_APP_BOUND_DOMAINS 只在 iOS 開（PlatformEnableCocoa.h），Service Worker 的權限檢查
//   （parentProcessHasServiceWorkerEntitlement）在 macOS 一律是 true；所以這裡不加 WKAppBoundDomains／limitsNavigationsToAppBoundDomains
//  （在 macOS 是空操作，萬一哪天生效反而會擋掉 Discord／Google 登入頁）。資料存在 websiteDataStore .default()，App 專用、跟 Safari 分開。
// 編譯見 mac/README.md（mac/build.sh，GitHub Actions 的 mac-build 也是跑它）。
import Cocoa
import WebKit

let SITE = "https://project-sekai-center.com"
let HOSTS: Set<String> = ["project-sekai-center.com", "www.project-sekai-center.com"]
/// 本站（含 games. 等子網域：登入、通知 API 都在 games.project-sekai-center.com）
func isSiteHost(_ h: String?) -> Bool {
    guard let h = h?.lowercased() else { return false }
    return HOSTS.contains(h) || h.hasSuffix(".project-sekai-center.com")
}

/// 介面文字：依系統語言挑繁中／日文／英文（網站本身的語言由網站設定決定）
func L(_ zh: String, _ ja: String, _ en: String) -> String {
    let p = (Locale.preferredLanguages.first ?? "zh").lowercased()
    if p.hasPrefix("ja") { return ja }
    if p.hasPrefix("zh") { return zh }
    return en
}

final class AppDelegate: NSObject, NSApplicationDelegate, NSWindowDelegate, NSMenuDelegate,
                         WKNavigationDelegate, WKUIDelegate, WKDownloadDelegate {
    var window: NSWindow!
    var web: WKWebView!
    var titleObs: NSKeyValueObservation?
    var downloads: [ObjectIdentifier: URL] = [:]
    var pendingURL: URL?
    let defaults = UserDefaults.standard

    // MARK: 啟動

    func applicationDidFinishLaunching(_ note: Notification) {
        NSApp.mainMenu = buildMenu()

        let cfg = WKWebViewConfiguration()
        cfg.websiteDataStore = .default()                       // 登入、設定、收藏都存著，下次打開還在
        cfg.mediaTypesRequiringUserActionForPlayback = []       // 待機畫面、播放清單接下一首不會被擋
        cfg.preferences.javaScriptCanOpenWindowsAutomatically = true
        if #available(macOS 12.3, *) { cfg.preferences.isElementFullscreenEnabled = true }
        cfg.applicationNameForUserAgent = "Version/17.0 Safari/605.1.15 SEKAICenterMac/" + appVersion()
        // 網站看得出自己在 Mac App 裡（html 多一個 in-mac-app class，下載頁會改顯示「你已經在用 App」）
        let mark = "document.documentElement.classList.add('in-mac-app');try{localStorage.setItem('sekai-in-mac','1')}catch(e){}"
        cfg.userContentController.addUserScript(WKUserScript(source: mark, injectionTime: .atDocumentStart, forMainFrameOnly: true))

        web = WKWebView(frame: .zero, configuration: cfg)
        web.navigationDelegate = self
        web.uiDelegate = self
        web.allowsBackForwardNavigationGestures = true
        web.allowsMagnification = true
        if #available(macOS 13.3, *) { web.isInspectable = true }
        let z = defaults.double(forKey: "pageZoom")
        if z >= 0.5 && z <= 3 { web.pageZoom = z }

        window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1280, height: 840),
                          styleMask: [.titled, .closable, .miniaturizable, .resizable],
                          backing: .buffered, defer: false)
        window.title = "SEKAI 中心"
        window.minSize = NSSize(width: 420, height: 520)
        window.contentView = web
        window.delegate = self
        window.tabbingMode = .disallowed
        window.collectionBehavior.insert(.fullScreenPrimary)
        window.center()
        window.setFrameAutosaveName("SEKAIMain")
        window.makeKeyAndOrderFront(nil)

        titleObs = web.observe(\.title, options: [.new]) { [weak self] w, _ in
            let t = (w.title ?? "").trimmingCharacters(in: .whitespaces)
            self?.window.title = t.isEmpty ? "SEKAI 中心" : t
        }

        load(pendingURL ?? URL(string: SITE + "/?src=mac")!)
        pendingURL = nil
        NSApp.activate(ignoringOtherApps: true)
    }

    func appVersion() -> String {
        (Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String) ?? "1.0"
    }

    func load(_ url: URL) { web.load(URLRequest(url: url)) }
    func go(_ path: String) { show(); load(URL(string: SITE + path)!) }

    func show() {
        if window.isMiniaturized { window.deminiaturize(nil) }
        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
    }

    // 點 Dock 圖示：視窗被關掉（藏起來）時叫回來
    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool {
        show(); return true
    }
    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { false }
    func applicationSupportsSecureRestorableState(_ app: NSApplication) -> Bool { true }

    // 關視窗＝藏起來：正在播的歌、待機畫面都不會斷；⌘Q 才是真的結束
    func windowShouldClose(_ sender: NSWindow) -> Bool {
        sender.orderOut(nil); return false
    }

    // sekaicenter://db/songs → https://project-sekai-center.com/db/songs
    func application(_ application: NSApplication, open urls: [URL]) {
        guard let u = urls.first else { return }
        var target: URL?
        if u.scheme == "sekaicenter" {
            let path = ((u.host ?? "") + u.path).trimmingCharacters(in: CharacterSet(charactersIn: "/"))
            let q = u.query.map { "?" + $0 } ?? ""
            target = URL(string: SITE + "/" + path + q)
        } else if u.scheme == "https" && isSiteHost(u.host) {
            target = u
        }
        guard let t = target else { return }
        if web == nil { pendingURL = t } else { show(); load(t) }
    }

    // MARK: 選單

    func item(_ title: String, _ action: Selector?, _ key: String = "", _ mods: NSEvent.ModifierFlags = [.command], target: AnyObject? = nil, tag: Int = 0) -> NSMenuItem {
        let m = NSMenuItem(title: title, action: action, keyEquivalent: key)
        m.keyEquivalentModifierMask = mods
        if let t = target { m.target = t }
        m.tag = tag
        return m
    }

    func hiddenAlt(_ m: NSMenuItem) -> NSMenuItem { m.isHidden = true; m.allowsKeyEquivalentWhenHidden = true; return m }

    func submenu(_ title: String, _ items: [NSMenuItem]) -> NSMenuItem {
        let top = NSMenuItem(title: title, action: nil, keyEquivalent: "")
        let m = NSMenu(title: title)
        items.forEach { m.addItem($0) }
        top.submenu = m
        return top
    }

    let SPACES: [(String, String, String, String)] = [
        ("今天", "今日", "Today", "/"),
        ("活動", "イベント", "Events", "/event"),
        ("圖鑑", "図鑑", "Database", "/db"),
        ("工具", "ツール", "Tools", "/tool"),
        ("我的", "マイページ", "Me", "/me"),
    ]

    func buildMenu() -> NSMenu {
        let main = NSMenu()
        let name = "SEKAI 中心"

        let services = NSMenuItem(title: L("服務", "サービス", "Services"), action: nil, keyEquivalent: "")
        services.submenu = NSMenu(); NSApp.servicesMenu = services.submenu
        main.addItem(submenu(name, [
            item(L("關於 \(name)", "\(name)について", "About \(name)"), #selector(NSApplication.orderFrontStandardAboutPanel(_:)), ""),
            .separator(),
            item(L("設定…", "設定…", "Settings…"), #selector(openSettings), ",", target: self),
            .separator(),
            services,
            .separator(),
            item(L("隱藏 \(name)", "\(name)を隠す", "Hide \(name)"), #selector(NSApplication.hide(_:)), "h"),
            item(L("隱藏其他", "ほかを隠す", "Hide Others"), #selector(NSApplication.hideOtherApplications(_:)), "h", [.command, .option]),
            item(L("顯示全部", "すべてを表示", "Show All"), #selector(NSApplication.unhideAllApplications(_:)), ""),
            .separator(),
            item(L("結束 \(name)", "\(name)を終了", "Quit \(name)"), #selector(NSApplication.terminate(_:)), "q"),
        ]))

        main.addItem(submenu(L("編輯", "編集", "Edit"), [
            item(L("還原", "取り消す", "Undo"), Selector(("undo:")), "z"),
            item(L("重做", "やり直す", "Redo"), Selector(("redo:")), "z", [.command, .shift]),
            .separator(),
            item(L("剪下", "カット", "Cut"), #selector(NSText.cut(_:)), "x"),
            item(L("拷貝", "コピー", "Copy"), #selector(NSText.copy(_:)), "c"),
            item(L("貼上", "ペースト", "Paste"), #selector(NSText.paste(_:)), "v"),
            item(L("全選", "すべてを選択", "Select All"), #selector(NSText.selectAll(_:)), "a"),
            .separator(),
            item(L("搜尋站內…", "サイト内を検索…", "Search…"), #selector(openSearch), "k", target: self),
        ]))

        main.addItem(submenu(L("顯示方式", "表示", "View"), [
            item(L("重新載入", "再読み込み", "Reload"), #selector(reload), "r", target: self),
            .separator(),
            item(L("實際大小", "実際のサイズ", "Actual Size"), #selector(zoomReset), "0", target: self),
            item(L("放大", "拡大", "Zoom In"), #selector(zoomIn), "+", target: self),
            hiddenAlt(item(L("放大", "拡大", "Zoom In"), #selector(zoomIn), "=", target: self)),   // 不用按 Shift 的 ⌘=
            item(L("縮小", "縮小", "Zoom Out"), #selector(zoomOut), "-", target: self),
            .separator(),
            item(L("待機畫面", "待機画面", "Standby"), #selector(openStandby), "s", [.command, .shift], target: self),
            item(L("進入全螢幕", "フルスクリーンにする", "Enter Full Screen"), #selector(NSWindow.toggleFullScreen(_:)), "f", [.command, .control]),
        ]))

        var goItems: [NSMenuItem] = []
        for (i, s) in SPACES.enumerated() {
            goItems.append(item(L(s.0, s.1, s.2), #selector(goSpace(_:)), String(i + 1), target: self, tag: i))
        }
        goItems += [
            .separator(),
            item(L("上一頁", "戻る", "Back"), #selector(goBack), "[", target: self),
            item(L("下一頁", "進む", "Forward"), #selector(goForward), "]", target: self),
            .separator(),
            item(L("拷貝這頁的網址", "このページの URL をコピー", "Copy Page Link"), #selector(copyLink), "c", [.command, .shift], target: self),
            item(L("用瀏覽器打開這頁", "ブラウザで開く", "Open in Browser"), #selector(openInBrowser), "o", [.command, .option], target: self),
        ]
        main.addItem(submenu(L("前往", "移動", "Go"), goItems))

        let win = submenu(L("視窗", "ウインドウ", "Window"), [
            item(L("縮到最小", "しまう", "Minimize"), #selector(NSWindow.performMiniaturize(_:)), "m"),
            item(L("縮放", "拡大／縮小", "Zoom"), #selector(NSWindow.performZoom(_:)), ""),
            .separator(),
            item(L("SEKAI 中心", "SEKAI 中心", "SEKAI Center"), #selector(showMain), "0", [.command, .option], target: self),
            .separator(),
            item(L("全部移到最前", "すべてを手前に移動", "Bring All to Front"), #selector(NSApplication.arrangeInFront(_:)), ""),
        ])
        NSApp.windowsMenu = win.submenu
        main.addItem(win)

        let help = submenu(L("輔助說明", "ヘルプ", "Help"), [
            item(L("使用說明", "使い方", "User Guide"), #selector(openHelp), "?", target: self),
            item(L("更新紀錄", "更新履歴", "What's New"), #selector(openWhatsNew), "", target: self),
            item(L("Mac App 下載頁", "Mac アプリのページ", "Mac App Page"), #selector(openMacPage), "", target: self),
        ])
        NSApp.helpMenu = help.submenu
        main.addItem(help)
        return main
    }

    // Dock 圖示右鍵選單
    func applicationDockMenu(_ sender: NSApplication) -> NSMenu? {
        let m = NSMenu()
        m.addItem(item(L("待機畫面", "待機画面", "Standby"), #selector(openStandby), "", [], target: self))
        m.addItem(.separator())
        for (i, s) in SPACES.enumerated() { m.addItem(item(L(s.0, s.1, s.2), #selector(goSpace(_:)), "", [], target: self, tag: i)) }
        return m
    }

    // MARK: 選單動作

    @objc func goSpace(_ sender: NSMenuItem) { go(SPACES[sender.tag].3) }
    @objc func openStandby() { go("/?standby=1") }
    @objc func openSettings() { go("/?page=settings") }
    @objc func openHelp() { go("/?page=tut") }
    @objc func openWhatsNew() { go("/?page=updates") }
    @objc func openMacPage() { go("/me/help/mac") }
    @objc func showMain() { show() }
    @objc func reload() { show(); web.reload() }
    @objc func goBack() { if web.canGoBack { web.goBack() } }
    @objc func goForward() { if web.canGoForward { web.goForward() } }

    // 站內的搜尋面板本來就是 ⌘K：照樣送一個 ⌘K 給網頁
    @objc func openSearch() {
        show()
        web.evaluateJavaScript("document.dispatchEvent(new KeyboardEvent('keydown',{key:'k',code:'KeyK',metaKey:true,bubbles:true,cancelable:true}))")
    }

    func setZoom(_ z: Double) {
        let v = min(3, max(0.5, (z * 100).rounded() / 100))
        web.pageZoom = v
        defaults.set(v, forKey: "pageZoom")
    }
    @objc func zoomIn() { setZoom(web.pageZoom + 0.1) }
    @objc func zoomOut() { setZoom(web.pageZoom - 0.1) }
    @objc func zoomReset() { setZoom(1) }

    @objc func copyLink() {
        guard let u = web.url?.absoluteString else { return }
        NSPasteboard.general.clearContents()
        NSPasteboard.general.setString(u, forType: .string)
    }
    @objc func openInBrowser() {
        if let u = web.url, u.scheme?.hasPrefix("http") == true { NSWorkspace.shared.open(u) }
    }

    // MARK: 網頁導覽

    func isSite(_ u: URL) -> Bool { isSiteHost(u.host) }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        if action.shouldPerformDownload { decisionHandler(.download); return }
        guard let u = action.request.url, let scheme = u.scheme?.lowercased() else { decisionHandler(.allow); return }
        if ["about", "blob", "data", "javascript"].contains(scheme) { decisionHandler(.allow); return }
        if scheme != "http" && scheme != "https" {          // mailto:、discord:// 之類交給系統
            NSWorkspace.shared.open(u); decisionHandler(.cancel); return
        }
        let mainFrame = action.targetFrame?.isMainFrame ?? true
        // 使用者在本站點了站外連結：用預設瀏覽器開。
        // 登入（Discord／Google）是先點到 games.project-sekai-center.com 再轉到登入頁：子網域算本站；
        // 已經在登入頁（目前這頁不是本站）時點的連結也留在 App 裡，登入完才轉得回來（1.0.1 以前會跑到瀏覽器、App 裡登不進去）
        if mainFrame && action.navigationType == .linkActivated && !isSite(u) && (webView.url.map({ isSite($0) }) ?? true) {
            NSWorkspace.shared.open(u); decisionHandler(.cancel); return
        }
        decisionHandler(.allow)
    }

    func webView(_ webView: WKWebView, decidePolicyFor response: WKNavigationResponse, decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void) {
        if !response.canShowMIMEType { decisionHandler(.download); return }
        if let r = response.response as? HTTPURLResponse,
           let cd = r.value(forHTTPHeaderField: "Content-Disposition"), cd.lowercased().hasPrefix("attachment") {
            decisionHandler(.download); return
        }
        decisionHandler(.allow)
    }

    // target=_blank／window.open：站內的就在這個視窗開，站外的交給瀏覽器
    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let u = action.request.url {
            if isSite(u) { webView.load(action.request) } else if u.scheme?.hasPrefix("http") == true { NSWorkspace.shared.open(u) }
        }
        return nil
    }

    // 沒網路時給一頁說明＋重試，不要白畫面
    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        let e = error as NSError
        if e.code == NSURLErrorCancelled || (e.domain == "WebKitErrorDomain" && e.code == 102) { return }
        let title = L("連不上 SEKAI 中心", "SEKAI 中心に接続できません", "Can't reach SEKAI Center")
        let msg = L("請確認網路連線，再按重試。", "ネットワーク接続を確認して、もう一度お試しください。", "Check your connection and try again.")
        let btn = L("重試", "再試行", "Try Again")
        let html = """
        <!doctype html><meta charset="utf-8"><meta name="color-scheme" content="light dark">
        <body style="margin:0;height:100vh;display:grid;place-items:center;font:15px -apple-system,sans-serif;background:Canvas;color:CanvasText">
        <div style="text-align:center"><div style="font-size:40px">☁︎</div><h2 style="margin:8px 0">\(title)</h2>
        <p style="opacity:.7">\(msg)</p><p style="opacity:.5;font-size:12px">\(e.localizedDescription)</p>
        <button onclick="location.href='\(SITE)/'" style="font:inherit;padding:8px 22px;border-radius:999px;border:0;background:#0b8fa3;color:#fff">\(btn)</button></div>
        """
        webView.loadHTMLString(html, baseURL: nil)
    }

    // 網頁的內容程序當掉（記憶體不夠等）：自動重載，不要留一片白
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { webView.reload() }

    // MARK: 下載（分享圖卡、APK 之類）→「下載」資料夾

    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) { download.delegate = self }
    func webView(_ webView: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) { download.delegate = self }

    func download(_ download: WKDownload, decideDestinationUsing response: URLResponse, suggestedFilename: String, completionHandler: @escaping (URL?) -> Void) {
        let fm = FileManager.default
        let dir = fm.urls(for: .downloadsDirectory, in: .userDomainMask).first ?? fm.temporaryDirectory
        let base = (suggestedFilename as NSString).deletingPathExtension
        let ext = (suggestedFilename as NSString).pathExtension
        var dest = dir.appendingPathComponent(suggestedFilename)
        var n = 2
        while fm.fileExists(atPath: dest.path) {
            dest = dir.appendingPathComponent(ext.isEmpty ? "\(base) \(n)" : "\(base) \(n).\(ext)")
            n += 1
        }
        downloads[ObjectIdentifier(download)] = dest
        completionHandler(dest)
    }

    func downloadDidFinish(_ download: WKDownload) {
        if let u = downloads.removeValue(forKey: ObjectIdentifier(download)) {
            NSWorkspace.shared.activateFileViewerSelecting([u])
        }
    }

    func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) {
        downloads.removeValue(forKey: ObjectIdentifier(download))
    }

    // MARK: 網頁的對話框與檔案選擇

    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) {
        let a = NSAlert(); a.messageText = message; a.addButton(withTitle: L("好", "OK", "OK"))
        a.beginSheetModal(for: window) { _ in completionHandler() }
    }

    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        let a = NSAlert(); a.messageText = message
        a.addButton(withTitle: L("好", "OK", "OK")); a.addButton(withTitle: L("取消", "キャンセル", "Cancel"))
        a.beginSheetModal(for: window) { r in completionHandler(r == .alertFirstButtonReturn) }
    }

    func webView(_ webView: WKWebView, runJavaScriptTextInputPanelWithPrompt prompt: String, defaultText: String?, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (String?) -> Void) {
        let a = NSAlert(); a.messageText = prompt
        let f = NSTextField(frame: NSRect(x: 0, y: 0, width: 280, height: 24)); f.stringValue = defaultText ?? ""
        a.accessoryView = f
        a.addButton(withTitle: L("好", "OK", "OK")); a.addButton(withTitle: L("取消", "キャンセル", "Cancel"))
        a.window.initialFirstResponder = f
        a.beginSheetModal(for: window) { r in completionHandler(r == .alertFirstButtonReturn ? f.stringValue : nil) }
    }

    func webView(_ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping ([URL]?) -> Void) {
        let p = NSOpenPanel()
        p.allowsMultipleSelection = parameters.allowsMultipleSelection
        p.canChooseDirectories = parameters.allowsDirectories
        p.canChooseFiles = true
        p.beginSheetModal(for: window) { r in completionHandler(r == .OK ? p.urls : nil) }
    }
}

let app = NSApplication.shared
let delegate = AppDelegate()
app.delegate = delegate
app.setActivationPolicy(.regular)
app.run()
