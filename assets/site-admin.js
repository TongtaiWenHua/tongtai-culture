/* 通泰文化 · 宣传站管理与统计
 *  - 访问统计：页面浏览 / 渠道点击，上报到共用后端
 *  - 管理入口：口令直接登录（skipBio）；本机指纹受 WebAuthn rpId 须与页面同域限制，跨域/备用域名下不强制，失败自动回退口令
 *  - 文案覆盖：登录后页面内可改文字，保存到后端下发的文案覆盖字典，访客刷新即见
 * 说明：本脚本只做前端交互，鉴权与数据落库均在后端完成。
 */
(function () {
  "use strict";

  var API = "https://tongtai-app.pages.dev";
  var LS_TOKEN = "tt_admin_token";
  var LS_INSTALL = "tt_install_id";

  var token = localStorage.getItem(LS_TOKEN) || "";
  var admin = !!token;
  // 临时浏览模式：移除可编辑态，链接/抽屉/滚动完全按访客方式工作；
  // 用 sessionStorage 在同一次标签会话的页面跳转间保持，关闭标签后自动回到编辑态
  var browseMode = false;
  try { browseMode = sessionStorage.getItem("tt_browse") === "1"; } catch (e) {}
  var saveTimer = null;
  var copyReady = null;

  /* ---------- 工具 ---------- */
  function installId() {
    var id = localStorage.getItem(LS_INSTALL);
    if (!id) {
      id = "tt_" + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
      localStorage.setItem(LS_INSTALL, id);
    }
    return id;
  }

  function api(path, body, method) {
    var opt = { method: method || (body ? "POST" : "GET"), headers: {} };
    if (token) opt.headers["Authorization"] = "Bearer " + token;
    if (body) { opt.headers["Content-Type"] = "application/json"; opt.body = JSON.stringify(body); }
    return fetch(API + path, opt).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (!r.ok) throw new Error(j.message || ("HTTP " + r.status));
        return j;
      });
    });
  }

  /* 启动时校验本地残留 token 是否仍然有效；过期则清除并退出管理态 */
  function verifyToken() {
    if (!token) return Promise.resolve(false);
    return api("/api/admin/content").then(function () {
      return true;
    }).catch(function () {
      localStorage.removeItem(LS_TOKEN);
      token = ""; admin = false;
      return false;
    });
  }

  function logoutLocal() {
    localStorage.removeItem(LS_TOKEN);
    token = ""; admin = false; browseMode = false;
    try { sessionStorage.removeItem("tt_browse"); } catch (e) {}
    document.body.classList.remove("tt-admin");
    document.querySelectorAll("[contenteditable]").forEach(function (el) {
      el.removeAttribute("contenteditable");
      el.classList.remove("tt-editable", "tt-linktext");
    });
    if (shell) updateModeUI();
  }

  // 关闭可能仍打开的手机端导航抽屉，避免与管理浮层叠加、背景滚动被锁
  function closeMobileMenu() {
    document.body.classList.remove("menu-open");
    var head = document.querySelector(".site-head");
    if (head) head.classList.remove("menu-open");
    document.body.style.overflow = "";
    document.documentElement.style.overflow = ""; // 与 site.js 的 html 滚动锁定配对清理
    var ov = document.querySelector(".menu-overlay");
    if (ov) ov.classList.remove("on");
  }

  function updateModeUI() {
    if (!shell) return;
    shell.modeBtn.hidden = !(admin && !browseMode);
    shell.fab.textContent = browseMode ? "编辑" : "管理";
    shell.fab.setAttribute("aria-label", browseMode ? "返回文案编辑" : "管理入口");
  }

  function enterBrowseMode() {
    flushSave(); // 切换前先把未保存的改动落库
    browseMode = true;
    try { sessionStorage.setItem("tt_browse", "1"); } catch (e) {}
    closeMobileMenu();
    var lb = document.getElementById("lightbox");
    if (lb) lb.classList.remove("on");
    document.body.classList.remove("tt-admin");
    document.querySelectorAll("[contenteditable]").forEach(function (el) {
      el.removeAttribute("contenteditable");
      el.classList.remove("tt-editable", "tt-linktext");
    });
    updateModeUI();
    toast("已切换为浏览模式，可正常点链接、滑动页面；点右下角「编辑」返回改字");
  }

  function exitBrowseMode() {
    browseMode = false;
    try { sessionStorage.removeItem("tt_browse"); } catch (e) {}
    bindEditable();
    updateModeUI();
    toast("已回到编辑模式：普通文字点一下即可改，链接文字双击修改");
  }

  function toast(msg) {
    var el = document.getElementById("toast");
    if (!el) {
      el = document.createElement("div");
      el.id = "toast"; el.className = "toast"; document.body.appendChild(el);
    }
    el.textContent = msg; el.classList.add("on");
    clearTimeout(el._h);
    el._h = setTimeout(function () { el.classList.remove("on"); }, 2400);
  }

  function pageName() {
    var m = location.pathname.match(/([a-z]+)\.html/);
    return m ? m[1] : "index";
  }

  /* ---------- 统计上报 ---------- */
  function report(kind, target) {
    try {
      api("/api/stat/calc", { installId: installId(), kind: kind, target: target || "", country: "", source: "culture" }).catch(function () {});
    } catch (e) { /* 上报失败不影响浏览 */ }
  }

  function trackPage() { report("site_page_" + pageName()); }

  /* ---------- 后端文案覆盖字典 ---------- */
  function loadCopy() {
    copyReady = fetch(API + "/api/culture/copy").then(function (r) { return r.json(); }).then(function (j) {
      if (j && j.copy) {
        // 兼容后端早期整包快照：简体首页 s5.title 曾缺“一”，被存成“有问，便有一答”，且该覆盖优先级高于前端字典。
        // 仅当后端值与该旧默认值完全一致时升级为当前默认；店主若已自行改成其它文案则原样保留。
        // 管理员下次在后台保存时，collectCopy 会从已更新的 DOM 收集并整体回写，后端数据随之自愈。
        try {
          var zhCopy = j.copy["zh-Hans"];
          if (zhCopy && zhCopy["s5.title"] === "有问，便有一答") {
            zhCopy["s5.title"] = "有一问，便有一答";
          }
        } catch (e) {}
        window.TT_COPY = j.copy;
        if (window.ttRelang) window.ttRelang();
      }
    }).catch(function () {});
    return copyReady;
  }

  /* ---------- WebAuthn 指纹辅助 ---------- */
  function b64ToBuf(s) {
    s = String(s || "").replace(/-/g, "+").replace(/_/g, "/");
    while (s.length % 4) s += "=";
    var bin = atob(s), u = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    return u.buffer;
  }
  function bufToB64(buf) {
    var bytes = new Uint8Array(buf), s = "";
    for (var i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
    return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }

  function bioLogin(info) {
    var pk = info.mode === "setup"
      ? navigator.credentials.create({
        publicKey: {
          challenge: b64ToBuf(info.challenge),
          rp: { id: info.host, name: "通泰文化 管理端" },
          user: { id: b64ToBuf(bufToB64(new TextEncoder().encode("tongtai-admin"))), name: "admin", displayName: "通泰文化 管理员" },
          pubKeyCredParams: [{ type: "public-key", alg: -7 }, { type: "public-key", alg: -257 }],
          authenticatorSelection: { authenticatorAttachment: "platform", userVerification: "required", residentKey: "preferred" },
          timeout: 30000, attestation: "none"
        }
      })
      : navigator.credentials.get({
        publicKey: {
          challenge: b64ToBuf(info.challenge),
          rpId: info.host,
          userVerification: "required",
          timeout: 30000,
          allowCredentials: info.credId ? [{ type: "public-key", id: b64ToBuf(info.credId) }] : []
        }
      });
    return pk.then(function (cred) {
      if (!cred) throw new Error("未完成指纹验证");
      var cd = bufToB64(cred.response.clientDataJSON);
      var body = { pid: info.pid, id: bufToB64(cred.rawId), clientDataJSON: cd, device: navigator.platform || "" };
      if (info.mode === "setup") return api("/api/admin/webauthn/register", body);
      body.authenticatorData = bufToB64(cred.response.authenticatorData);
      return api("/api/admin/webauthn/verify", body);
    }).then(function (j) {
      if (j && j.token) { token = j.token; localStorage.setItem(LS_TOKEN, token); admin = true; }
    });
  }

  /* ---------- 管理面板 / 登录框 ---------- */
  function buildShell() {
    var fab = document.createElement("button");
    fab.className = "tt-fab"; fab.type = "button"; fab.textContent = "管理";
    fab.setAttribute("aria-label", "管理入口");
    document.body.appendChild(fab);

    // 编辑态下的“临时浏览”开关：退出 contenteditable，链接/抽屉/滚动恢复访客行为
    var modeBtn = document.createElement("button");
    modeBtn.className = "tt-mode"; modeBtn.type = "button"; modeBtn.textContent = "浏览";
    modeBtn.setAttribute("aria-label", "临时退出编辑，正常点击链接和滑动页面");
    modeBtn.hidden = true;
    document.body.appendChild(modeBtn);

    var mask = document.createElement("div");
    mask.className = "tt-mask"; mask.hidden = true;
    mask.innerHTML =
      '<div class="tt-card" role="dialog" aria-modal="true">' +
      '<button type="button" class="tt-close" data-act="close" aria-label="关闭">×</button>' +
      '<div class="tt-brand">通泰文化 · 管理端</div>' +
      '<div class="tt-body" data-role="body"></div>' +
      '<div class="tt-msg" data-role="msg"></div>' +
      '<div class="tt-actions" data-role="actions"></div>' +
      "</div>";
    document.body.appendChild(mask);

    mask.querySelector('[data-act="close"]').addEventListener("click", closeMask);
    mask.addEventListener("click", function (e) { if (e.target === mask) closeMask(); });
    fab.addEventListener("click", function () {
      if (!admin) return openLogin();
      if (browseMode) return exitBrowseMode();
      openPanel();
    });
    modeBtn.addEventListener("click", enterBrowseMode);
    return { fab: fab, modeBtn: modeBtn, mask: mask, body: mask.querySelector('[data-role="body"]'), msg: mask.querySelector('[data-role="msg"]'), actions: mask.querySelector('[data-role="actions"]') };
  }

  var shell = null;

  function showMsg(text) { shell.msg.textContent = text || ""; }

  // 仅关闭浮层，不退出登录、不取消页面上的可编辑状态；用户可直接点页面文字改字
  function closeMask() { if (shell) shell.mask.hidden = true; }

  function openLogin() {
    closeMobileMenu();
    shell.mask.hidden = false;
    shell.body.innerHTML =
      '<form id="tt-login-form" class="tt-form">' +
      '<label>管理口令</label>' +
      '<input type="password" name="password" autocomplete="current-password" placeholder="请输入管理口令" required>' +
      '<button class="tt-btn" type="submit">验证口令并进入</button>' +
      "</form>";
    shell.actions.innerHTML = "";
    showMsg("");

    var form = shell.body.querySelector("#tt-login-form");

    function saveTokenAndEnter(j) {
      if (j && j.token) {
        token = j.token;
        localStorage.setItem(LS_TOKEN, token);
        admin = true;
        afterLogin();
        return true;
      }
      return false;
    }

    // 口令直接登录：后端校验口令通过后，skipBio 直接签发 token。
    // 不再把指纹作为必经步骤——WebAuthn 要求 rpId 与当前页面域名一致，
    // 而宣传站经 GitHub Pages / 自定义域名访问、接口在另一域名，跨域时系统
    // 指纹弹窗不会拉起、直接报 rpId 错误，会把用户挡在登录门外。
    function passwordLogin(pwd) {
      return api("/api/admin/login", { password: pwd, skipBio: true }).then(function (j) {
        if (saveTokenAndEnter(j)) return;
        return bioFallback(pwd, j);
      });
    }

    // 仅当后端返回指纹挑战、且 rpId 与当前页面同域（或为其可注册后缀）时才尝试；
    // 任何指纹失败/取消/不兼容都自动回退到口令登录，绝不卡住进入。
    function bioFallback(pwd, info) {
      function fallback() {
        return api("/api/admin/login", { password: pwd, skipBio: true }).then(function (j) {
          if (!saveTokenAndEnter(j)) throw new Error("登录失败");
        });
      }
      var host = info && info.host;
      var loc = String(location.hostname || "").toLowerCase();
      var rpOk = !!host && (host === loc || loc.endsWith("." + String(host).toLowerCase()));
      if (!window.PublicKeyCredential || !rpOk) {
        return fallback().catch(function (err) {
          showMsg((err && err.message) || "口令不正确，或无法连接服务");
        });
      }
      showMsg("请在系统弹窗中按提示验证指纹 / 面容…");
      return bioLogin(info).then(function () { afterLogin(); }).catch(function () {
        showMsg("指纹不可用，已改用口令登录…");
        return fallback().catch(function (err) {
          showMsg((err && err.message) || "口令不正确");
        });
      });
    }

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var pwd = form.password.value;
      if (!pwd) { showMsg("请输入管理口令"); return; }
      showMsg("正在验证…");
      passwordLogin(pwd).catch(function (err) {
        showMsg((err && err.message) || "口令不正确，或无法连接服务");
      });
    });
  }

  function afterLogin() {
    browseMode = false;
    try { sessionStorage.removeItem("tt_browse"); } catch (e) {}
    bindEditable();
    openPanel();
    toast("已进入管理模式：点文字改字；点链接会跳转，双击链接文字可改");
  }

  function openPanel() {
    closeMobileMenu();
    shell.mask.hidden = false;
    shell.body.innerHTML =
      '<div class="tt-panel-tabs">' +
      '<button type="button" data-tab="edit" class="on">文案编辑</button>' +
      '<button type="button" data-tab="stats">访问统计</button>' +
      "</div>" +
      '<div data-pane="edit" class="tt-pane"><p class="tt-hint">点下方「完成，去页面改字」关闭本窗，再直接点击网页上的文字即可修改，改动自动保存。<br>导航、按钮等<strong>链接文字：单击跳转页面，双击可修改文字</strong>；若想正常翻页或滑动，可点「临时浏览」或右下角「浏览」按钮退出编辑态。</p><div id="tt-copy-view"></div></div>' +
      '<div data-pane="stats" class="tt-pane" hidden><div id="tt-stats">加载中…</div></div>';
    shell.actions.innerHTML =
      '<button class="tt-btn done" type="button" data-act="done">完成，去页面改字</button>' +
      '<button class="tt-btn ghost" type="button" data-act="browse">临时浏览（正常点链接 / 滑动页面）</button>' +
      '<button class="tt-btn ghost" type="button" data-act="logout">退出登录</button>' +
      '<button class="tt-btn mini" type="button" data-act="resetbio">解绑本机指纹</button>';
    showMsg("");

    shell.body.querySelector(".tt-panel-tabs").addEventListener("click", function (e) {
      var b = e.target.closest("button[data-tab]"); if (!b) return;
      shell.body.querySelectorAll(".tt-panel-tabs button").forEach(function (x) { x.classList.toggle("on", x === b); });
      shell.body.querySelectorAll(".tt-pane").forEach(function (p) { p.hidden = p.dataset.pane !== b.dataset.tab; });
      if (b.dataset.tab === "stats") loadStats();
    });

    shell.actions.querySelector('[data-act="done"]').addEventListener("click", function () {
      closeMask();
      toast("现在可直接点页面文字修改，自动保存；点右下角「管理」可重开本窗");
    });
    shell.actions.querySelector('[data-act="browse"]').addEventListener("click", function () {
      closeMask();
      enterBrowseMode();
    });
    shell.actions.querySelector('[data-act="logout"]').addEventListener("click", function () {
      logoutLocal();
      shell.mask.hidden = true; toast("已退出管理模式");
    });
    shell.actions.querySelector('[data-act="resetbio"]').addEventListener("click", function () {
      api("/api/admin/webauthn/reset", {}).then(function () { toast("已解绑本机指纹"); }).catch(function (err) { showMsg(err.message); });
    });

    renderCopyView();
    loadStats();
  }

  /* ---------- 文案编辑 ---------- */
  function currentDict() {
    var lang = window.ttGetLang ? window.ttGetLang() : "zh-Hans";
    window.TT_COPY[lang] = window.TT_COPY[lang] || {};
    return { lang: lang, dict: window.TT_COPY[lang] };
  }

  function bindEditable() {
    document.body.classList.add("tt-admin");
    document.querySelectorAll("[data-i18n]").forEach(function (el) {
      el.setAttribute("contenteditable", "true");
      el.classList.add("tt-editable");
      // 事件只绑一次：浏览/编辑模式来回切换时只改 contenteditable 属性，避免重复触发保存
      if (el._ttBound) return;
      el._ttBound = true;
      el.addEventListener("compositionstart", function () { el._ttComposing = true; });
      el.addEventListener("compositionend", function () {
        el._ttComposing = false;
        scheduleSave();
      });
      el.addEventListener("input", function (e) {
        // 中文/日文输入法组词、选字、标点提交期间不触发保存，避免打断输入
        if (e && (e.isComposing || e.keyCode === 229)) return;
        if (el._ttComposing) return;
        scheduleSave();
      });
      el.addEventListener("blur", scheduleSave);
      // 链接/按钮内的文字：单击优先跳转，双击才进入改字，避免管理态把导航“锁死”
      if (el.closest && el.closest("a")) bindLinkEdit(el);
    });
    updateModeUI();
  }

  // 链接文字的点击分流：
  //  - 尚未聚焦该文字时，单击延迟约 260ms 执行跳转（给双击留判定窗口），双击则取消跳转并全选文字进入编辑；
  //  - 已经聚焦正在改字时，点击只用于移动光标/选字，不跳转；
  //  - 修饰键点击（Ctrl/Cmd 新开标签等）直接放行浏览器默认行为；
  //  - 浏览模式下所有处理短路，完全按访客方式点击。
  function bindLinkEdit(el) {
    el.classList.add("tt-linktext");
    var timer = null;
    function clearTimer() { if (timer) { clearTimeout(timer); timer = null; } }

    el.addEventListener("mousedown", function (e) {
      if (browseMode || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      if (el.contains(document.activeElement)) return; // 已在编辑：允许放置光标
      e.preventDefault(); // 阻止本次按下直接把光标放进链接文字，否则单击会被编辑区吞掉
    }, true);

    el.addEventListener("click", function (e) {
      if (browseMode) return;
      var a = el.closest("a");
      if (!a) return;
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      if (el.contains(document.activeElement)) return; // 编辑中：放行光标操作
      e.preventDefault();
      clearTimer();
      timer = setTimeout(function () {
        timer = null;
        if (a.getAttribute("aria-disabled") === "true") return; // 占位链接：由站点提示“即将上线”
        var href = a.getAttribute("href");
        if (a.target === "_blank" || (href && /^https?:\/\//i.test(href))) {
          var win = window.open(a.href, a.target === "_blank" ? "_blank" : "_self", "noopener");
          if (!win) location.href = a.href; // 弹窗被拦截时退化为当前页跳转
        } else if (href && href !== "#") {
          location.href = a.href;
        }
      }, 260);
    }, true);

    el.addEventListener("dblclick", function (e) {
      if (browseMode) return;
      e.preventDefault();
      e.stopPropagation();
      clearTimer();
      el.focus();
      try {
        var range = document.createRange();
        range.selectNodeContents(el);
        var sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(range);
      } catch (_) {}
    }, true);
  }

  // 中文编辑态标点兜底：部分输入法处于“中文输入 + 英文标点”时，按反斜杠键会直接
  // 上屏 “\” 而不是顿号“、”。中文文案几乎不用反斜杠，故在可编辑区域内把该物理键
  // 统一转为“、”，避免标点模式漂移导致顿号打不出来（仅中文语言、非组词、非修饰键）。
  function bindPunctuationFallback() {
    document.addEventListener("keydown", function (e) {
      if (browseMode || e.isComposing || e.keyCode === 229) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      var t = e.target;
      if (!t || !t.closest || !t.closest('[contenteditable="true"]')) return;
      var lang = window.ttGetLang ? window.ttGetLang() : "zh-Hans";
      if (lang !== "zh-Hans" && lang !== "zh-Hant") return;
      if (e.code !== "Backslash" && e.key !== "\\") return;
      e.preventDefault();
      var inserted = false;
      try { inserted = document.execCommand("insertText", false, "、"); } catch (_) { inserted = false; }
      if (!inserted) {
        var sel = window.getSelection();
        if (sel && sel.rangeCount) {
          var range = sel.getRangeAt(0);
          range.deleteContents();
          var node = document.createTextNode("、");
          range.insertNode(node);
          range.setStartAfter(node);
          range.collapse(true);
          sel.removeAllRanges();
          sel.addRange(range);
          t.dispatchEvent(new Event("input", { bubbles: true }));
        }
      }
    }, true);
  }

  function collectCopy() {
    var { lang, dict } = currentDict();
    document.querySelectorAll("[data-i18n]").forEach(function (el) {
      var k = el.getAttribute("data-i18n");
      var v = el.textContent;
      if (v != null && v !== "") dict[k] = v;
    });
    return window.TT_COPY;
  }

  function postCopy(keepalive) {
    var afterReady = copyReady ? copyReady : Promise.resolve();
    return afterReady.then(function () {
      var copy = collectCopy();
      if (keepalive && token) {
        // 页面跳转/关闭前的最后一次保存：keepalive 让请求在卸载后仍能发出
        return fetch(API + "/api/admin/culture-copy", {
          method: "POST",
          headers: { "Content-Type": "application/json", "Authorization": "Bearer " + token },
          body: JSON.stringify({ copy: copy }),
          keepalive: true
        }).then(function (r) { return r.json().catch(function () { return {}; }); });
      }
      return api("/api/admin/culture-copy", { copy: copy });
    });
  }

  function scheduleSave() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(function () {
      postCopy(false).then(function () {
        showMsg("已保存");
        toast("已保存");
        // 保存后不再调用 ttRelang 整页重绘：它会用 textContent 重建正在编辑的元素，
        // 使光标跳回行首并打断中文输入法组词/标点。当前 DOM 即最新内容，刷新后由后端字典应用。
      }).catch(function (err) {
        var msg = (err && err.message) || "保存失败";
        if (/401|过期|登录/i.test(msg)) {
          logoutLocal();
          showMsg("登录已过期，请重新进入管理模式");
          toast("登录已过期，请重新登录");
        } else {
          showMsg("保存失败：" + msg);
          toast("保存失败：" + msg);
        }
      });
    }, 500);
  }

  // 立即保存（切换浏览模式、页面跳转/关闭前调用），避免防抖未触发就离开导致最后几个字丢失
  function flushSave() {
    clearTimeout(saveTimer);
    if (!admin) return Promise.resolve();
    return postCopy(true).catch(function () {});
  }

  function renderCopyView() {
    var { lang, dict } = currentDict();
    var keys = Object.keys(dict);
    var box = document.getElementById("tt-copy-view");
    if (!box) return;
    box.innerHTML = keys.length
      ? '<div class="tt-hint">当前语言：' + lang + "，已覆盖 " + keys.length + " 条文案。</div>"
      : '<div class="tt-hint">当前语言暂无后台覆盖文案，直接在页面上修改即可。</div>';
  }

  function loadStats() {
    var box = document.getElementById("tt-stats");
    if (!box) return;
    api("/api/admin/stats").then(function (r) {
      var site = (r.byKind || []).filter(function (x) { return String(x[0]).indexOf("site_") === 0; });
      var html = "";
      if (site.length) {
        html += "<table class='tt-table'><thead><tr><th>来源</th><th>次数</th></tr></thead><tbody>";
        site.forEach(function (x) { html += "<tr><td>" + x[0] + "</td><td>" + x[1] + "</td></tr>"; });
        html += "</tbody></table>";
      } else {
        html = "<div class='tt-hint'>暂无宣传站访问记录。</div>";
      }
      var days = (r.days || []).slice(-7);
      if (days.length) {
        html += "<div class='tt-hint mt8'>近 7 天总访问：</div><div class='tt-days'>" +
          days.map(function (d) { return "<span>" + d.label + " · " + d.n + "</span>"; }).join("") + "</div>";
      }
      box.innerHTML = html;
    }).catch(function (err) { box.textContent = "统计加载失败：" + err.message; });
  }

  /* ---------- 启动 ---------- */
  function init() {
    shell = buildShell();
    updateModeUI();
    loadCopy();
    trackPage();

    /* Esc 关闭浮层（不退出登录） */
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && shell && !shell.mask.hidden) closeMask();
    });

    /* 中文编辑态顿号兜底（\ 键 → 、），与登录态无关，内部自行判断是否可编辑 */
    bindPunctuationFallback();

    /* 离开页面（点链接跳转/关闭标签）前把待保存内容立即发出 */
    window.addEventListener("pagehide", function () { if (admin) flushSave(); });

    /* 渠道点击上报 */
    document.addEventListener("click", function (e) {
      var ch = e.target.closest("[data-channel]");
      if (ch) report("site_contact_" + ch.getAttribute("data-channel"));
    });

    /* 先校验本地残留 token 是否仍有效；有效时按浏览/编辑模式决定是否绑定可编辑态 */
    verifyToken().then(function (ok) {
      if (!ok) return;
      if (browseMode) {
        updateModeUI(); // 会话内处于临时浏览：翻页后保持非编辑态，FAB 显示“编辑”供返回
      } else {
        bindEditable();
      }
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
