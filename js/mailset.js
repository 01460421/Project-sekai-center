/* ---------- 「我的帳號」的 Email 通知設定 ----------
   後端是 worker/src/mailprefs.js（/api/mail*）。做法同 js/admhealth.js：匯出一個回傳成員物件的函式，
   進「我的帳號」時 loadMailSet() 動態載入後 Object.assign 到 App 上（方法裡的 this 就是 App）。
   模板在 templates/account.html 的「Email 通知」卡片（ms* 開頭的值）。
   - 站方沒接寄信服務（Gmail／Resend）：只顯示說明，通知照樣在站內「通知」頁。
   - Google 登入的信箱免驗證，一鍵採用；其他地址寄驗證信，點信裡的連結確認後才會開始寄。
   - 每封信都有一鍵取消連結；地址只回給本人，不會給其他使用者看到。 */
const F = (s, ...a) => s.replace(/\{(\d)\}/g, (_, i) => a[i]);

export function mailSetMembers() {
  return {
    async loadMailData() {
      try { const d = await this.api('/api/mail'); this.setState({ mailSet: (d && d.mail) || null, msErr: false }); }
      catch (e) { this.setState({ msErr: true }); }
    },
    async mailPost(path, body, okMsg) {
      if (this.state.msBusy) return;
      this.setState({ msBusy: true, msMsg: '' });
      try {
        const d = await this.api('/api/mail/' + path, { method: 'POST', body: body || {} });
        this.setState({ mailSet: (d && d.mail) || this.state.mailSet, msMsg: okMsg ? okMsg(d) : '', msEdit: false });
      } catch (e) {
        const j = (e && e.data) || {};
        if (j.mail) this.setState({ mailSet: j.mail });
        this.setState({ msMsg: j.message || '操作失敗，請稍後再試。' });
      } finally { this.setState({ msBusy: false }); }
    },
    mailVals(s) {
      const M = s.mailSet;
      const on = !!(M && M.enabled), has = !!(M && M.email), ready = !!(M && M.ready);
      const g = (M && M.google_email) || '';
      const off = (M && M.off) || [];
      const editing = !!s.msEdit || (ready && !has);
      return {
        msLoading: !M && !s.msErr, msLoadErr: !M && !!s.msErr,
        msOff: !!M && !ready,
        msReady: ready,
        msDot: on ? 'var(--ok)' : has ? 'var(--warn)' : 'var(--text-3)',
        // 句子與地址分兩格：地址不翻譯（js/i18n.js 只會把數字換成 {n} 查詞典）
        msStatus: on ? '已開啟，通知會寄到' : has ? '已關閉（信箱已驗證，目前不寄信）' : '還沒有設定通知信箱',
        msAddr: has ? M.email : '',
        msHas: has, msOn: on,
        msToggleTxt: on ? '關閉 Email 通知' : '開啟 Email 通知',
        msUseG: ready && !!g && g !== (M && M.email),
        msGAddr: g,
        msEditing: editing, msCanEdit: ready && has && !s.msEdit, msCanCancel: !!s.msEdit && has,
        msIn: s.msEmailIn || '',
        msPending: !!(M && M.pending),
        msPendAddr: (M && M.pending) || '',
        msSendTxt: s.msBusy ? '處理中…' : (M && M.resend_in > 0) ? F('寄驗證信（{0} 秒後可再寄）', M.resend_in) : '寄驗證信',
        msBusy: !!s.msBusy,
        msCats: on ? ((M && M.cats) || []).map(c => {
          const yes = off.indexOf(c.k) < 0;
          return { k: c.k, n: c.n, pressed: yes ? 'true' : 'false', bd: yes ? 'var(--cta)' : 'var(--border)', bg: yes ? 'color-mix(in oklab,var(--cta) 12%,var(--card))' : 'var(--card)', fg: yes ? 'var(--ink)' : 'var(--text-3)', mark: yes ? '✓ ' : '' };
        }) : [],
        msHasCats: on && !!((M && M.cats) || []).length,
        msMsg: s.msMsg || '',
        onMsInput: e => this.setState({ msEmailIn: e.currentTarget.value }),
        onMsEdit: () => this.setState({ msEdit: true, msMsg: '' }),
        onMsCancel: () => this.setState({ msEdit: false, msMsg: '' }),
        onMsSend: () => {
          const v = String(this.state.msEmailIn || '').trim();
          if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v)) { this.setState({ msMsg: 'Email 格式不對，請再檢查一次。' }); return; }
          this.mailPost('address', { email: v }, d => (d && d.verified) ? '已開啟 Email 通知。' : '驗證信已寄出，點信裡的連結完成設定。');
        },
        onMsGoogle: () => this.mailPost('address', { email: g }, () => '已開啟 Email 通知。'),
        onMsToggle: () => this.mailPost('settings', { enabled: !on }, d => (d && d.mail && d.mail.enabled) ? '已開啟 Email 通知。' : '已關閉 Email 通知，站內通知照常。'),
        onMsCat: e => {
          const k = e.currentTarget.dataset.k, cur = off.slice(), i = cur.indexOf(k);
          if (i >= 0) cur.splice(i, 1); else cur.push(k);
          this.mailPost('settings', { off: cur });
        },
        onMsRemove: () => { if (confirm('移除通知信箱？之後就不會再寄 Email。')) this.mailPost('remove', {}, () => '已移除通知信箱。'); },
      };
    },
  };
}
