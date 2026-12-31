/* 通泰文化 · 站点脚本（无第三方依赖，全部本地执行） */
(function () {
  "use strict";

  var I18N = window.SITE_I18N || {};
  var MEDIA = window.SITE_MEDIA || {};
  /* 后端下发的文案覆盖字典（管理员编辑后保存，四语 key→文案） */
  window.TT_COPY = window.TT_COPY || {};
  var LANGS = ["zh-Hans", "zh-Hant", "en", "ar", "vi", "ru", "de", "fr"];
  var LANG_NAMES = {
    "zh-Hans": "简体中文", "zh-Hant": "繁體中文", en: "English", ar: "العربية",
    vi: "Tiếng Việt", ru: "Русский", de: "Deutsch", fr: "Français"
  };
  var LANG_ATTR = { "zh-Hans": "zh-CN", "zh-Hant": "zh-TW" };
  var OG_LOCALE = {
    "zh-Hans": "zh_CN", "zh-Hant": "zh_TW", en: "en_US", ar: "ar_SA",
    vi: "vi_VN", ru: "ru_RU", de: "de_DE", fr: "fr_FR"
  };
  /* LINE / 微信等无网页直达链接的渠道：点击复制账号，引导到对应 App 内搜索添加 */
  var COPY_MSG = {
    "zh-Hans": "账号已复制，请打开对应 App 搜索添加",
    "zh-Hant": "帳號已複製，請開啟對應 App 搜尋新增",
    en: "Account copied. Please search and add it in the app.",
    ar: "تم نسخ الحساب. يرجى البحث عنه وإضافته داخل التطبيق.",
    vi: "Đã sao chép tài khoản. Vui lòng tìm và thêm trong ứng dụng.",
    ru: "Аккаунт скопирован. Найдите и добавьте его в приложении.",
    de: "Konto kopiert. Bitte in der App suchen und hinzufügen.",
    fr: "Compte copié. Recherchez-le et ajoutez-le dans l'application."
  };
  var COPY_LINK_MSG = {
    "zh-Hans": "链接已复制，可粘贴到浏览器打开",
    "zh-Hant": "連結已複製，可貼到瀏覽器開啟",
    en: "Link copied. Paste it into your browser to open.",
    ar: "تم نسخ الرابط. الصقه في المتصفح لفتحه.",
    vi: "Đã sao chép liên kết. Hãy dán vào trình duyệt để mở.",
    ru: "Ссылка скопирована. Вставьте её в браузер, чтобы открыть.",
    de: "Link kopiert. Fügen Sie ihn zum Öffnen in den Browser ein.",
    fr: "Lien copié. Collez-le dans votre navigateur pour l'ouvrir."
  };
  var FALLBACK = I18N["zh-Hans"] || {};

  /* ---------- 语言 ---------- */
  function pickLang() {
    var q = new URLSearchParams(location.search).get("lang");
    if (q && LANGS.indexOf(q) > -1) return q;
    var saved = localStorage.getItem("tt_lang");
    if (saved && LANGS.indexOf(saved) > -1) return saved;
    var nav = (navigator.language || "zh-CN").toLowerCase();
    if (nav.indexOf("ar") === 0) return "ar";
    if (nav.indexOf("vi") === 0) return "vi";
    if (nav.indexOf("ru") === 0) return "ru";
    if (nav.indexOf("de") === 0) return "de";
    if (nav.indexOf("fr") === 0) return "fr";
    if (nav.indexOf("zh") === 0) {
      return /(tw|hk|mo|hant)/.test(nav) ? "zh-Hant" : "zh-Hans";
    }
    return "en";
  }

  var current = pickLang();

  function t(key) {
    var d = I18N[current] || {};
    return d[key] != null ? d[key] : (FALLBACK[key] != null ? FALLBACK[key] : "");
  }

  function applyLang(lang) {
    current = lang;
    localStorage.setItem("tt_lang", lang);
    var dict = I18N[lang] || FALLBACK;
    var copy = (window.TT_COPY && window.TT_COPY[lang]) || {};
    // 必须使用规范语言码（zh-Hans/zh-Hant）：首页竖排交错 CSS 与多语逻辑都依赖它；og:locale 另由 OG_LOCALE 映射为 zh_CN/zh_TW
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === "ar" ? "rtl" : "ltr";

    var activeEl = document.activeElement;
    document.querySelectorAll("[data-i18n]").forEach(function (el) {
      var k = el.getAttribute("data-i18n");
      var v = copy[k] != null ? copy[k] : (dict[k] != null ? dict[k] : FALLBACK[k]);
      if (v == null) return;
      // 正在编辑（含中文输入法组词/选字）的元素不要重写文本，否则光标跳回行首、
      // 并打断输入法组合，导致顿号等标点提交失败而回退成斜杠
      if (activeEl && (el === activeEl || el.contains(activeEl))) return;
      if (el.textContent !== v) el.textContent = v;
    });
    document.querySelectorAll("[data-i18n-ph]").forEach(function (el) {
      var k = el.getAttribute("data-i18n-ph");
      var v = copy[k] != null ? copy[k] : dict[k];
      if (v != null) el.setAttribute("placeholder", v);
    });
    if (dict["meta.title"]) document.title = dict["meta.title"];
    var md = document.querySelector('meta[name="description"]');
    if (md && (dict["meta.desc"] || dict["meta.descShort"])) md.setAttribute("content", dict["meta.desc"] || dict["meta.descShort"]);
    var ogt = document.querySelector('meta[property="og:title"]');
    if (ogt && dict["meta.title"]) ogt.setAttribute("content", dict["meta.title"]);
    var ogd = document.querySelector('meta[property="og:description"]');
    if (ogd && dict["meta.desc"]) ogd.setAttribute("content", dict["meta.desc"]);
    var ogl = document.querySelector('meta[property="og:locale"]');
    if (ogl) ogl.setAttribute("content", OG_LOCALE[lang] || "zh_CN");
    var twt = document.querySelector('meta[name="twitter:title"]');
    if (twt && dict["meta.title"]) twt.setAttribute("content", dict["meta.title"]);
    var twd = document.querySelector('meta[name="twitter:description"]');
    if (twd && dict["meta.desc"]) twd.setAttribute("content", dict["meta.desc"]);

    var currentName = document.getElementById("langCurrentName");
    if (currentName) currentName.textContent = LANG_NAMES[lang] || lang;
    document.querySelectorAll("#langMenu [data-lang]").forEach(function (b) {
      var on = b.getAttribute("data-lang") === lang;
      b.setAttribute("aria-selected", on ? "true" : "false");
      b.classList.toggle("on", on);
    });
    document.body.classList.toggle("is-rtl", lang === "ar");
  }

  /* 头图短视频：自动播一遍后停住，点击可重播；刷新页面后再次自动播放 */
  function setupHeroVideo(v) {
    v.loop = false;
    v.style.cursor = "pointer";
    v.addEventListener("ended", function () { v.pause(); });
    v.addEventListener("click", function () {
      if (v.ended) v.currentTime = 0;
      v.play().catch(function () {});
    });
    v.play().catch(function () {});
  }

  /* 风采页短视频：静默、不自动播，点击播放一遍；播完停住，再次点击可无限重播 */
  function setupGalleryVideo(v) {
    v.loop = false;
    v.muted = true;
    v.setAttribute("muted", "");
    v.setAttribute("playsinline", "");
    v.style.cursor = "pointer";
    v.addEventListener("ended", function () { v.pause(); });
    v.addEventListener("click", function () {
      if (v.ended) v.currentTime = 0;
      v.play().catch(function () {});
    });
  }

  /* ---------- 图片 / 视频 ---------- */
  function applyMedia() {
    document.querySelectorAll("[data-media]").forEach(function (img) {
      var key = img.getAttribute("data-media");
      var src = (MEDIA.sections || {})[key];
      if (src) img.src = src;
    });

    var heroBox = document.querySelector(".hero-media");
    if (heroBox) {
      var v = heroBox.querySelector("video");
      if (!v && MEDIA.heroVideo) {
        v = document.createElement("video");
        v.src = MEDIA.heroVideo;
        v.muted = true; v.autoplay = true; v.playsInline = true;
        v.setAttribute("playsinline", "");
        v.setAttribute("preload", "metadata");
        v.poster = MEDIA.heroImage || "";
        var old = heroBox.querySelector("img");
        if (old) old.replaceWith(v); else heroBox.appendChild(v);
      }
      if (v) setupHeroVideo(v);
    }

    var grid = document.getElementById("galGrid");
    if (grid && MEDIA.galleryTiles) {
      grid.innerHTML = MEDIA.galleryTiles.map(function (item) {
        var cap = '<figcaption data-i18n="' + item.cap + '"></figcaption>';
        if (item.type === "video") {
          return '<figure class="gal-item gal-item--video" data-full="' + item.src + '">' +
            '<video src="' + item.src + '" muted playsinline preload="metadata" decoding="async"></video>' + cap + '</figure>';
        }
        return '<figure class="gal-item" data-full="' + item.img + '">' +
          '<img src="' + item.img + '" alt="" loading="lazy" decoding="async">' + cap + '</figure>';
      }).join("");
      grid.querySelectorAll(".gal-item--video video").forEach(setupGalleryVideo);
    }

    var slot = document.getElementById("videoSlot");
    if (slot && MEDIA.galleryVideo) {
      slot.classList.remove("video-slot");
      slot.innerHTML = '<video class="gal-video-main" src="' + MEDIA.galleryVideo + '" muted playsinline preload="metadata" style="width:100%;aspect-ratio:16/9;background:#000"></video>';
      setupGalleryVideo(slot.querySelector("video"));
    }

    var storeBtns = document.querySelectorAll("[data-store]");
    storeBtns.forEach(function (b) {
      if (MEDIA.storeUrl) {
        b.setAttribute("href", MEDIA.storeUrl);
        b.removeAttribute("aria-disabled");
        b.classList.remove("is-soon");
      } else {
        b.setAttribute("href", "#");
        b.setAttribute("aria-disabled", "true");
        b.classList.add("is-soon");
      }
    });

    document.querySelectorAll("[data-channel]").forEach(function (el) {
      var ch = el.getAttribute("data-channel");
      var url = (MEDIA.contacts || {})[ch];
      if (url) {
        el.setAttribute("href", url);
        el.removeAttribute("aria-disabled");
        el.removeAttribute("data-copy");
        var s = el.querySelector(".soon");
        if (s) s.remove();
      } else {
        var handleEl = el.querySelector(".handle");
        var handle = handleEl ? handleEl.textContent.trim() : "";
        if (handle) {
          // 无网页直达（LINE / 微信）：卡片已展示账号或号码，点击复制后到对应 App 搜索
          var copyText = /^\+[\d\s-]+$/.test(handle) ? handle.replace(/[\s-]/g, "") : handle;
          el.setAttribute("href", "#");
          el.removeAttribute("aria-disabled");
          el.setAttribute("data-copy", copyText);
        } else {
          el.setAttribute("href", "#");
          el.setAttribute("aria-disabled", "true");
        }
      }
    });
  }

  /* ---------- 顶栏 ---------- */
  function initHead() {
    var head = document.querySelector(".site-head");
    if (!head) return;
    var onScroll = function () {
      head.classList.toggle("is-solid", window.scrollY > 40);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });

    var toggle = head.querySelector(".nav-toggle");
    if (toggle) {
      // 抽屉遮罩：点击抽屉外的暗区即可关闭，避免菜单打开后背景被锁、用户误以为“卡住”
      var overlay = document.createElement("div");
      overlay.className = "menu-overlay";
      document.body.appendChild(overlay);
      // 背景滚动锁定必须作用于真实滚动容器 <html>（site.css 给 html 设了 overflow-x:hidden，overflow-y 随之计算为 auto）。
      // 若给 body 设 overflow:hidden，body 会变成一个不滚动的滚动容器，使 .site-head 的 sticky 吸附失效、顶栏随页面滚走；
      // 叠加顶栏 backdrop-filter 对 fixed 抽屉的包含块关系，抽屉会被带到视口外（手机端只剩遮罩和关闭叉）。
      var lockScroll = function (lock) {
        document.documentElement.style.overflow = lock ? "hidden" : "";
        document.body.style.overflow = ""; // 清理旧版本可能写在 body 上的内联锁定
      };
      var closeMenu = function () {
        head.classList.remove("menu-open");
        document.body.classList.remove("menu-open");
        lockScroll(false);
        overlay.classList.remove("on");
      };
      toggle.addEventListener("click", function () {
        var open = head.classList.toggle("menu-open");
        document.body.classList.toggle("menu-open", open);
        lockScroll(open);
        overlay.classList.toggle("on", open);
      });
      overlay.addEventListener("click", closeMenu);
      head.querySelectorAll(".nav a").forEach(function (a) {
        a.addEventListener("click", closeMenu);
      });
      var menuClose = document.querySelector(".menu-close");
      if (menuClose) menuClose.addEventListener("click", closeMenu);
      document.addEventListener("keydown", function (e) {
        if (e.key === "Escape") closeMenu();
      });
    }

    var langSelect = document.getElementById("langSelect");
    var langCurrent = document.getElementById("langCurrent");
    var langMenu = document.getElementById("langMenu");
    if (langSelect && langCurrent && langMenu) {
      /* 浮层挂到 body：脱离 .site-head 的 backdrop-filter 层叠上下文，
         避免被正文大图/合成层压住（与移动抽屉关闭按钮同一处理思路） */
      if (langMenu.parentElement !== document.body) document.body.appendChild(langMenu);

      function positionLangMenu() {
        var r = langCurrent.getBoundingClientRect();
        var mw = langMenu.offsetWidth || 196;
        var mh = langMenu.offsetHeight || 292;
        var vw = window.innerWidth, vh = window.innerHeight, gap = 8;
        var isRtl = document.documentElement.dir === "rtl";
        var left = isRtl ? (r.right - mw) : r.left;
        left = Math.max(8, Math.min(left, vw - mw - 8));
        var top = r.bottom + gap;
        if (top + mh > vh - 8 && r.top - gap - mh > 8) top = r.top - gap - mh;
        langMenu.style.left = left + "px";
        langMenu.style.top = top + "px";
      }

      function setLangMenu(open) {
        langMenu.hidden = !open;
        langCurrent.setAttribute("aria-expanded", open ? "true" : "false");
        langSelect.classList.toggle("open", open);
        if (open) {
          positionLangMenu();
          requestAnimationFrame(positionLangMenu);
        }
      }
      langCurrent.addEventListener("click", function (e) {
        e.stopPropagation();
        setLangMenu(langMenu.hidden);
      });
      langMenu.querySelectorAll("[data-lang]").forEach(function (b) {
        b.addEventListener("click", function () {
          applyLang(b.getAttribute("data-lang"));
          setLangMenu(false);
          langCurrent.focus();
        });
      });
      document.addEventListener("click", function (e) {
        if (!langSelect.contains(e.target) && !langMenu.contains(e.target)) setLangMenu(false);
      });
      document.addEventListener("keydown", function (e) {
        if (e.key === "Escape" && !langMenu.hidden) {
          setLangMenu(false);
          langCurrent.focus();
        }
      });
      /* 滚动/缩放时关闭，避免 fixed 浮层与触发按钮错位（capture 覆盖内部滚动容器） */
      window.addEventListener("resize", function () { setLangMenu(false); });
      window.addEventListener("scroll", function () { if (!langMenu.hidden) setLangMenu(false); }, true);
      /* 初始化时按当前语言回显下拉（兼容脚本加载顺序） */
      applyLang(current);
    }
  }

  /* ---------- 入场动画 ---------- */
  function initReveal() {
    var els = document.querySelectorAll(".reveal");
    if (!els.length) return;
    if (!("IntersectionObserver" in window)) {
      els.forEach(function (e) { e.classList.add("in"); });
      return;
    }
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) {
          en.target.classList.add("in");
          io.unobserve(en.target);
        }
      });
    }, { rootMargin: "0px 0px -12% 0px", threshold: 0.08 });
    els.forEach(function (e) { io.observe(e); });

    /* 兜底：某些环境（无头浏览器、旧内核、脚本延迟）不回传交叉状态，
       1.2 秒后把未触发的元素直接显示，避免出现空白区域 */
    setTimeout(function () {
      var rest = document.querySelectorAll(".reveal:not(.in)");
      for (var i = 0; i < rest.length; i++) rest[i].classList.add("in");
    }, 1200);
  }

  /* ---------- 图片灯箱 ---------- */
  function initLightbox() {
    var lb = document.getElementById("lightbox");
    if (!lb) return;
    document.addEventListener("click", function (e) {
      // 管理编辑态下禁用灯箱：避免点图改字时误弹层并锁住页面滚动；浏览模式（移除 tt-admin）自动恢复
      if (document.body.classList.contains("tt-admin")) return;
      var item = e.target.closest(".gal-item");
      if (item) {
        if (item.classList.contains("gal-item--video")) return;
        var img = lb.querySelector("img");
        img.src = item.getAttribute("data-full") || (item.querySelector("img") || {}).src;
        lb.classList.add("on");
        document.body.style.overflow = "hidden";
      }
    });
    lb.addEventListener("click", function () {
      lb.classList.remove("on");
      document.body.style.overflow = "";
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape") { lb.classList.remove("on"); document.body.style.overflow = ""; }
    });
  }

  /* ---------- 轻提示 ---------- */
  var toastTimer;
  function toast(msg) {
    var el = document.getElementById("toast");
    if (!el) return;
    el.textContent = msg;
    el.classList.add("on");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove("on"); }, 2600);
  }
  window.ttToast = toast;

  function legacyCopy(text) {
    var ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.top = "-9999px";
    ta.style.left = "-9999px";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    try { ta.setSelectionRange(0, text.length); } catch (e) {}
    var ok = false;
    try { ok = document.execCommand("copy"); } catch (err) { ok = false; }
    document.body.removeChild(ta);
    return ok;
  }

  function copyText(text) {
    var isLink = /^https?:\/\//i.test(text);
    var msg = (isLink ? (COPY_LINK_MSG[current] || COPY_LINK_MSG["zh-Hans"]) : (COPY_MSG[current] || COPY_MSG["zh-Hans"]));
    /* 1) 同步兼容路径：在点击手势内执行，覆盖微信/iOS/旧 WebView，且不弹剪贴板授权 */
    if (legacyCopy(text)) { toast(msg); return; }
    /* 2) 现代异步 API：加超时竞速，避免权限弹窗 pending 时点击无任何反馈 */
    if (navigator.clipboard && navigator.clipboard.writeText) {
      var timer;
      var timeout = new Promise(function (resolve) {
        timer = setTimeout(function () { resolve(false); }, 1000);
      });
      Promise.race([
        navigator.clipboard.writeText(text).then(function () { return true; }, function () { return false; }),
        timeout
      ]).then(function (ok) {
        clearTimeout(timer);
        if (ok) { toast(msg); return; }
        if (legacyCopy(text)) toast(msg); else toast(text);
      });
    } else {
      if (legacyCopy(text)) toast(msg); else toast(text);
    }
  }

  function initPlaceholders() {
    document.addEventListener("click", function (e) {
      var cp = e.target.closest("[data-copy]");
      if (cp) {
        e.preventDefault();
        copyText(cp.getAttribute("data-copy"));
        return;
      }
      var soon = e.target.closest('[aria-disabled="true"]');
      if (soon) {
        e.preventDefault();
        toast(t("ct.soon"));
      }
    });
  }

  /* ---------- 启动 ---------- */
  function boot() {
    applyLang(current);
    applyMedia();
    if (document.getElementById("galGrid")) applyLang(current);
    initHead();
    initReveal();
    initLightbox();
    initPlaceholders();
  }

  /* 供管理脚本调用：按当前语言重渲染文案、读取当前语言 */
  window.ttRelang = function () { applyLang(current); };
  window.ttGetLang = function () { return current; };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();