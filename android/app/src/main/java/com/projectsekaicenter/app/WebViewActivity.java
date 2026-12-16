package com.projectsekaicenter.app;

import android.content.res.Configuration;
import android.os.Build;
import android.os.Bundle;
import android.view.Display;
import android.view.View;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;

/**
 * 手機沒有 Chrome（或其他支援 TWA 的瀏覽器）時改用的 WebView 畫面（androidbrowserhelper 的 WebViewFallbackActivity 加強版）。
 * 有 Chrome 時不會用到這個畫面：全螢幕、更新率、螢幕常亮都由 Chrome 自己處理。
 *
 * 原版進網頁全螢幕（Fullscreen API，例如譜面模擬器的觀看／遊玩）時只加 FLAG_FULLSCREEN：
 * 只藏狀態列、導覽列還在（佔空間、邊緣容易誤觸），WebView 也不支援 Screen Wake Lock，看自動演奏時螢幕會自己變暗。
 * 這裡在全螢幕期間額外：
 *  · 狀態列＋導覽列都藏起來（沉浸模式，從邊緣滑才暫時叫出來）；
 *  · 螢幕保持常亮；
 *  · 指定螢幕的最高更新率（同解析度的顯示模式裡挑 Hz 最高的）：部分手機（例如 MIUI、EMUI）對不在白名單的 App 預設 60 Hz，
 *    只在全螢幕期間要求，離開全螢幕就交還系統決定，不額外耗電。
 * 另外依系統深淺色調整狀態列、導覽列的顏色（原版不管深色模式一律用淺色）。
 */
public class WebViewActivity extends com.google.androidbrowserhelper.trusted.WebViewFallbackActivity {
    private boolean mImmersive;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        applyBarColors();
    }

    /** 網頁進出全螢幕時，原版會加上／拿掉 FLAG_FULLSCREEN；視窗屬性一變就會叫到這裡。 */
    @Override
    public void onWindowAttributesChanged(WindowManager.LayoutParams params) {
        super.onWindowAttributesChanged(params);
        boolean fs = (params.flags & WindowManager.LayoutParams.FLAG_FULLSCREEN) != 0;
        if (fs != mImmersive) {
            mImmersive = fs;
            // 下面的動作也會改視窗屬性、再叫回這裡；mImmersive 已經更新，不會重複進來
            getWindow().getDecorView().post(this::applyImmersive);
        }
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        // 拉下通知欄、跳出系統對話框再回來：舊版 Android 的系統列旗標可能被清掉，重新藏一次
        if (hasFocus && mImmersive) hideSystemBars();
    }

    @Override
    public void onConfigurationChanged(Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        applyBarColors();   // 切換深色模式（uiMode 在 configChanges 裡，畫面不會重建）
        if (mImmersive) applyRefreshRate(true);   // 摺疊機展開／換螢幕：解析度變了，重挑一次顯示模式
    }

    private void applyImmersive() {
        if (isFinishing()) return;
        Window w = getWindow();
        if (mImmersive) {
            w.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            hideSystemBars();
        } else {
            w.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            showSystemBars();
        }
        applyRefreshRate(mImmersive);
    }

    @SuppressWarnings("deprecation")
    private void hideSystemBars() {
        Window w = getWindow();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            WindowInsetsController c = w.getInsetsController();
            if (c != null) {
                c.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
                c.hide(WindowInsets.Type.systemBars());
            }
        } else {
            w.getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                    | View.SYSTEM_UI_FLAG_FULLSCREEN
                    | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION);
        }
    }

    @SuppressWarnings("deprecation")
    private void showSystemBars() {
        Window w = getWindow();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            WindowInsetsController c = w.getInsetsController();
            if (c != null) c.show(WindowInsets.Type.systemBars());
        } else {
            w.getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_VISIBLE);
        }
        applyBarColors();   // 舊版 Android 清掉旗標時連淺色圖示的旗標也一起清了，補回來
    }

    /** on＝挑同解析度裡更新率最高的顯示模式；off＝0（交還系統決定）。 */
    @SuppressWarnings("deprecation")
    private void applyRefreshRate(boolean on) {
        try {
            Window w = getWindow();
            WindowManager.LayoutParams lp = w.getAttributes();
            int want = 0;
            if (on) {
                Display d = Build.VERSION.SDK_INT >= Build.VERSION_CODES.R ? getDisplay() : getWindowManager().getDefaultDisplay();
                if (d != null) {
                    Display.Mode cur = d.getMode();
                    Display.Mode best = cur;
                    for (Display.Mode m : d.getSupportedModes()) {
                        if (m.getPhysicalWidth() == cur.getPhysicalWidth() && m.getPhysicalHeight() == cur.getPhysicalHeight()
                                && m.getRefreshRate() > best.getRefreshRate() + 0.5f) best = m;
                    }
                    if (best != cur) want = best.getModeId();
                }
            }
            if (lp.preferredDisplayModeId != want) {
                lp.preferredDisplayModeId = want;
                w.setAttributes(lp);
            }
        } catch (RuntimeException e) {
            // 個別廠商的顯示模式 API 有問題時就算了：維持系統預設的更新率
        }
    }

    /** 依系統深淺色給狀態列、導覽列上色＋淺底用深色圖示（targetSdk 34：Android 15 以上也照樣有效）。 */
    @SuppressWarnings("deprecation")
    private void applyBarColors() {
        boolean night = (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK)
                == Configuration.UI_MODE_NIGHT_YES;
        Window w = getWindow();
        int color = getResources().getColor(night ? R.color.bar_dark : R.color.bar_light);
        w.setStatusBarColor(color);
        w.setNavigationBarColor(color);
        if (!mImmersive) {
            View decor = w.getDecorView();
            int f = decor.getSystemUiVisibility();
            int light = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR
                    | (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O ? View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR : 0);
            decor.setSystemUiVisibility(night ? (f & ~light) : (f | light));
        }
    }
}
