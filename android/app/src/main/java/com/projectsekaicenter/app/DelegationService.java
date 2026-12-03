package com.projectsekaicenter.app;

/**
 * 網站的通知（Web Push）交給 App 顯示。
 * androidbrowserhelper 的 DelegationService 預設就會處理通知權限（Android 13+ 跳系統的通知權限對話框），
 * 所以這裡不用另外註冊。
 */
public class DelegationService extends com.google.androidbrowserhelper.trusted.DelegationService {
}
