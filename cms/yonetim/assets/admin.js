/* =========================================================
   DikkatDA Yönetim Paneli (WordPress tarzı)
   Ekranlar: Başlangıç, Yazılar, Sayfalar, Ana Sayfa, Ortam, Mesajlar,
             Kullanıcılar, Ayarlar, Profil
   Sunucu: api.php (PHP). Sayfalar statik HTML olarak sunucuda güncellenir.
   ========================================================= */
(function () {
  "use strict";

  var SITE = new URL("../", location.href).href;          // site kökü (…/)
  var H = window.DikkatHome;
  var state = { user: null, csrf: "", unread: 0, dirty: false, leaveGuard: null };

  /* ================= Yardımcılar ================= */
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var esc = function (s) { return H.esc(s); };
  function h(tag, attrs) {
    var n = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      var v = attrs[k];
      if (v == null || v === false) return;
      if (k === "text") n.textContent = v;
      else if (k === "html") n.innerHTML = v;
      else if (k === "class") n.className = v;
      else if (k.slice(0, 2) === "on") n.addEventListener(k.slice(2), v);
      else n.setAttribute(k, v === true ? "" : v);
    });
    for (var i = 2; i < arguments.length; i++) {
      var c = arguments[i];
      (Array.isArray(c) ? c : [c]).forEach(function (x) { if (x != null && x !== false) n.appendChild(typeof x === "string" || typeof x === "number" ? document.createTextNode(String(x)) : x); });
    }
    return n;
  }
  function icon(name) {
    var s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    s.setAttribute("class", "ico");
    var u = document.createElementNS("http://www.w3.org/2000/svg", "use");
    u.setAttribute("href", "#i-" + name);
    s.appendChild(u);
    return s;
  }
  var clone = function (o) { return JSON.parse(JSON.stringify(o)); };
  var trMap = { "ç": "c", "ğ": "g", "ı": "i", "İ": "i", "ö": "o", "ş": "s", "ü": "u", "â": "a", "î": "i", "û": "u", "Ç": "c", "Ğ": "g", "Ö": "o", "Ş": "s", "Ü": "u" };
  function slugify(s) { return String(s || "").replace(/[çğıİöşüâîûÇĞÖŞÜ]/g, function (c) { return trMap[c]; }).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, ""); }
  function fmtTime(ts) { return ts ? new Date(ts * 1000).toLocaleString("tr-TR", { dateStyle: "medium", timeStyle: "short" }) : "—"; }
  function fmtDate(d) { return d ? new Date(d + "T00:00:00").toLocaleDateString("tr-TR", { day: "numeric", month: "long", year: "numeric" }) : ""; }
  function fmtSize(b) { return b > 1048576 ? (b / 1048576).toFixed(1) + " MB" : Math.max(1, Math.round(b / 1024)) + " KB"; }
  function today() { var d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); }

  function notice(msg, type, ms) {
    var n = h("div", { class: "notice " + (type || ""), html: msg });
    $("#notices").appendChild(n);
    setTimeout(function () { n.remove(); }, ms || (type === "error" ? 9000 : 4500));
  }
  function busy(on, text) { $("#busy").hidden = !on; if (text) $("#busyText").textContent = text; }

  function api(action, body, opts) {
    opts = opts || {};
    var init = { method: "POST", credentials: "same-origin", headers: { "X-CSRF-Token": state.csrf } };
    if (body instanceof FormData) init.body = body;
    else { init.headers["Content-Type"] = "application/json"; init.body = JSON.stringify(body || {}); }
    return fetch("api.php?a=" + encodeURIComponent(action), init).then(function (r) {
      if (opts.blob && r.ok) return r.blob();
      return r.json().catch(function () { return { ok: false, error: "Sunucudan geçersiz yanıt (HTTP " + r.status + ")." }; }).then(function (j) {
        if (r.status === 401 && action !== "login") { showAuth("login", j.error); throw new Error(j.error); }
        if (!j.ok) { var e = new Error(j.error || "İşlem başarısız."); e.status = r.status; throw e; }
        return j;
      });
    });
  }
  function fail(e) { busy(false); notice(esc(e.message || e), "error"); }

  function modal(title, body, opts) {
    opts = opts || {};
    var m = $("#modal");
    $("#modalTitle").textContent = title;
    var b = $("#modalBody"); b.innerHTML = ""; b.appendChild(body);
    $(".modal-box", m).className = "modal-box" + (opts.small ? " sm" : "");
    m.hidden = false;
    var close = function () { m.hidden = true; b.innerHTML = ""; document.removeEventListener("keydown", onKey); };
    var onKey = function (e) { if (e.key === "Escape") close(); };
    document.addEventListener("keydown", onKey);
    $(".modal-x", m).onclick = close;
    m.onclick = function (e) { if (e.target === m) close(); };
    var f = b.querySelector("input, textarea, select, button"); if (f) f.focus();
    return close;
  }

  function field(label, input, desc) {
    var id = input.id || ("f" + Math.random().toString(36).slice(2, 8));
    input.id = id;
    return h("div", { class: "field" }, h("label", { for: id, text: label }), input, desc ? h("span", { class: "desc", text: desc }) : null);
  }
  function setDirty(v) { state.dirty = v; }
  window.addEventListener("beforeunload", function (e) { if (state.dirty) { e.preventDefault(); e.returnValue = ""; } });

  /* ================= Sayfa HTML işlemleri ================= */
  var MAIN_RE = /<main id="main">[\s\S]*<\/main>/;
  function getMain(html) { var m = html.match(/<main id="main">([\s\S]*)<\/main>/); return m ? m[1] : ""; }
  function replaceMain(html, inner) { return html.replace(MAIN_RE, function () { return '<main id="main">' + inner + "</main>"; }); }
  function canonBase(html) { var m = html.match(/<link rel="canonical" href="(https?:\/\/[^/"]+\/)/); return m ? m[1] : SITE; }
  function getHead(html) {
    var t = (html.match(/<title>([\s\S]*?)<\/title>/) || [])[1] || "";
    var d = (html.match(/<meta name="description" content="([^"]*)"/) || [])[1] || "";
    var dec = function (s) { var x = document.createElement("textarea"); x.innerHTML = s; return x.value; };
    return { title: dec(t), desc: dec(d) };
  }
  function setHead(html, o) {
    if (o.title != null) html = html.replace(/<title>[\s\S]*?<\/title>/, function () { return "<title>" + esc(o.title) + "</title>"; })
      .replace(/(<meta property="og:title" content=")[^"]*"/, function (m, a) { return a + esc(o.title) + '"'; });
    if (o.desc != null) html = html.replace(/(<meta name="description" content=")[^"]*"/, function (m, a) { return a + esc(o.desc) + '"'; })
      .replace(/(<meta property="og:description" content=")[^"]*"/, function (m, a) { return a + esc(o.desc) + '"'; });
    if (o.canonical) html = html.replace(/(<link rel="canonical" href=")[^"]*"/, function (m, a) { return a + esc(o.canonical) + '"'; });
    if (o.ld) {
      html = html.replace(/\s*<script type="application\/ld\+json">[\s\S]*?<\/script>/g, "");
      var s = o.ld.map(function (x) { return '<script type="application/ld+json">' + JSON.stringify(x).replace(/</g, "\\u003c") + "</script>"; }).join("\n  ");
      html = html.replace("</head>", "  " + s + "\n</head>");
    }
    return html;
  }
  function editMain(html, fn) {
    var tpl = document.createElement("template");
    tpl.innerHTML = getMain(html);
    fn(tpl.content);
    var div = document.createElement("div"); div.appendChild(tpl.content.cloneNode(true));
    return replaceMain(html, div.innerHTML);
  }
  function svgI(name, cls) { return '<svg class="ico' + (cls ? " " + cls : "") + '" aria-hidden="true"><use href="#i-' + esc(name) + '"/></svg>'; }

  /* İzin verilen HTML (yazı içeriği) */
  var ALLOWED = { P: [], H2: ["id"], H3: ["id"], H4: [], UL: [], OL: [], LI: [], STRONG: [], B: [], EM: [], I: [], U: [], A: ["href", "target", "rel"], BLOCKQUOTE: [], IMG: ["src", "alt", "width", "height"], BR: [], FIGURE: [], FIGCAPTION: [], TABLE: [], THEAD: [], TBODY: [], TR: [], TH: [], TD: [], HR: [], CODE: [], PRE: [] };
  function sanitize(html) {
    var tpl = document.createElement("template");
    tpl.innerHTML = html;
    (function walk(node) {
      Array.prototype.slice.call(node.childNodes).forEach(function (c) {
        if (c.nodeType === 8) { c.remove(); return; }
        if (c.nodeType !== 1) return;
        var tag = c.tagName;
        if (tag === "DIV" || tag === "SPAN" || tag === "FONT") { walk(c); while (c.firstChild) c.parentNode.insertBefore(c.firstChild, c); if (tag === "DIV") c.parentNode.insertBefore(document.createElement("br"), c); c.remove(); return; }
        if (!ALLOWED[tag]) { c.remove(); return; }
        Array.prototype.slice.call(c.attributes).forEach(function (a) {
          if (ALLOWED[tag].indexOf(a.name) < 0) c.removeAttribute(a.name);
          else if ((a.name === "href" || a.name === "src") && /^\s*(javascript|data|vbscript):/i.test(a.value)) c.removeAttribute(a.name);
        });
        if (tag === "A" && /^https?:/i.test(c.getAttribute("href") || "") && c.getAttribute("href").indexOf(location.host) < 0) { c.setAttribute("target", "_blank"); c.setAttribute("rel", "noopener"); }
        walk(c);
      });
    })(tpl.content);
    var d = document.createElement("div"); d.appendChild(tpl.content);
    return d.innerHTML.replace(/<br>\s*(<\/(p|h2|h3|li)>)/g, "$1").trim();
  }

  /* ================= Yazı şablonları (bilgi-merkezi/ ve blog/ = 1 seviye) ================= */
  var THUMBS = ["thumb-1", "thumb-2", "thumb-3", "thumb-4", "thumb-5", "thumb-6"];
  function readTime(p) { var w = String(p.content || "").replace(/<[^>]+>/g, " ").split(/\s+/).filter(Boolean).length; return Math.max(1, Math.round(w / 200)); }
  function coverHtml(p, cls) {
    if (p.image) return '<div class="' + cls + '" style="background-image:url(\'../' + esc(p.image).replace(/'/g, "%27") + '\')"></div>';
    return '<div class="' + cls + " " + esc(p.cover || "thumb-4") + '"></div>';
  }
  function postCard(p) {
    return '        <a class="post-card" href="../blog/' + esc(p.slug) + '.html" data-tags="' + esc(slugify(p.category)) + '">\n' +
      '          <div class="media">' + coverHtml(p, "thumb") + '</div>\n' +
      '          <div class="post-body"><span class="post-cat">' + esc(p.category) + "</span><h3>" + esc(p.title) + "</h3><p>" + esc(p.excerpt) + '</p><span class="post-meta">' + fmtDate(p.date) + " · " + readTime(p) + " dk okuma</span></div>\n        </a>";
  }
  function postMain(p, published, base) {
    var url = base + "blog/" + p.slug + ".html";
    var more = published.filter(function (x) { return x.id !== p.id; }).slice(0, 3);
    var enc = encodeURIComponent(url);
    return "\n  <section class=\"page-hero compact\">\n    <div class=\"container page-hero-inner\">\n      <div class=\"page-hero-text\">\n" +
      '        <nav class="breadcrumb" aria-label="Sayfa yolu"><ol><li><a href="../index.html">Ana Sayfa</a></li><li><a href="../bilgi-merkezi/index.html">Bilgi Merkezi</a></li><li><a href="../bilgi-merkezi/blog.html">Blog</a></li><li aria-current="page">' + esc(p.title) + "</li></ol></nav>\n" +
      '        <span class="hero-eyebrow">' + esc(p.category) + "</span>\n        <h1>" + esc(p.title) + '</h1>\n        <p class="hero-lead">' + fmtDate(p.date) + " · " + readTime(p) + " dk okuma</p>\n      </div>\n    </div>\n  </section>\n" +
      '  <section class="section">\n    <div class="container with-sidebar">\n      <article class="main-col">\n        ' + coverHtml(p, "article-cover thumb") + '\n        <div class="prose article">\n' +
      (p.excerpt ? '            <p class="lead-p">' + esc(p.excerpt) + "</p>\n" : "") + "            " + p.content + "\n        </div>\n" +
      '        <div class="share">Paylaş:\n' +
      '          <a href="https://www.linkedin.com/sharing/share-offsite/?url=' + enc + '" target="_blank" rel="noopener" aria-label="LinkedIn\'de paylaş">' + svgI("linkedin") + "</a>\n" +
      '          <a href="https://twitter.com/intent/tweet?url=' + enc + '" target="_blank" rel="noopener" aria-label="X\'te paylaş">' + svgI("xsocial") + "</a>\n" +
      '          <a href="https://www.facebook.com/sharer/sharer.php?u=' + enc + '" target="_blank" rel="noopener" aria-label="Facebook\'ta paylaş">' + svgI("facebook") + "</a>\n        </div>\n      </article>\n" +
      '      <aside class="sidebar">\n        <div class="side-card"><h4>Diğer yazılar</h4><ul class="side-links">' + more.map(function (x) { return '<li><a href="../blog/' + esc(x.slug) + '.html">' + esc(x.title) + "</a></li>"; }).join("") + "</ul></div>\n" +
      '        <div class="side-card side-cta"><span class="promo-badge">Ücretsiz</span><h4>Uzmanımıza danışın</h4><p>Yazıda anlatılanları işletmenize nasıl uygulayacağınızı birlikte planlayalım.</p><a class="btn btn-primary btn-sm" href="../ucretsiz-araclar/ucretsiz-on-danismanlik.html">Görüşme planla ' + svgI("arrow-right") + "</a></div>\n      </aside>\n    </div>\n  </section>\n" +
      (more.length ? '  <section class="section section-soft">\n    <div class="container">\n      <div class="row-head"><h2>İlginizi <span class="accent">çekebilir</span></h2></div>\n      <div class="post-grid">\n' + more.map(postCard).join("\n") + "\n      </div>\n    </div>\n  </section>\n" : "");
  }
  function buildBlogFiles(posts, shells) {
    var pub = posts.filter(function (p) { return p.status === "publish"; }).sort(function (a, b) { return (b.date || "").localeCompare(a.date || ""); });
    var base = canonBase(shells.list);
    var cats = []; pub.forEach(function (p) { if (p.category && cats.indexOf(p.category) < 0) cats.push(p.category); });
    var files = {};
    files["bilgi-merkezi/blog.html"] = editMain(shells.list, function (root) {
      var bar = root.querySelector('[data-filter-group="blog"]');
      if (bar) bar.innerHTML = '<button type="button" class="chip active" data-filter="all">Tümü</button>' + cats.map(function (c) { return '<button type="button" class="chip" data-filter="' + esc(slugify(c)) + '">' + esc(c) + "</button>"; }).join("");
      var grid = root.querySelector('[data-filter-items="blog"]');
      if (grid) grid.innerHTML = "\n" + pub.map(postCard).join("\n") + "\n      ";
    });
    files["bilgi-merkezi/index.html"] = editMain(shells.index, function (root) {
      var grid = root.querySelector(".post-grid");
      if (grid) grid.innerHTML = "\n" + pub.slice(0, 3).map(postCard).join("\n") + "\n      ";
    });
    pub.forEach(function (p) {
      var url = base + "blog/" + p.slug + ".html";
      var html = replaceMain(shells.list, postMain(p, pub, base));
      files["blog/" + p.slug + ".html"] = setHead(html, {
        title: p.title + " | DikkatDA Blog", desc: p.excerpt || "", canonical: url,
        ld: [
          { "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [["Ana Sayfa", ""], ["Bilgi Merkezi", "bilgi-merkezi/index.html"], ["Blog", "bilgi-merkezi/blog.html"], [p.title]].map(function (c, i) { var o = { "@type": "ListItem", position: i + 1, name: c[0] }; if (c[1] != null) o.item = base + c[1]; return o; }) },
          { "@context": "https://schema.org", "@type": "BlogPosting", headline: p.title, description: p.excerpt || "", datePublished: p.date, dateModified: new Date((p.updated || Date.now() / 1000) * 1000).toISOString().slice(0, 10), author: { "@type": "Organization", name: "DikkatDA" }, publisher: { "@type": "Organization", name: "DikkatDA" }, mainEntityOfPage: url },
        ],
      });
    });
    return files;
  }
  function loadBlogShells() {
    return Promise.all([api("page.get", { path: "bilgi-merkezi/blog.html" }), api("page.get", { path: "bilgi-merkezi/index.html" })])
      .then(function (r) { return { list: r[0].html, index: r[1].html }; });
  }
  function savePosts(action, payload, posts) {
    busy(true, "Sayfalar güncelleniyor…");
    return loadBlogShells().then(function (shells) {
      payload.files = buildBlogFiles(posts, shells);
      return api(action, payload);
    }).then(function (r) { busy(false); return r; });
  }

  /* ================= Oturum ekranları ================= */
  function showAuth(mode, err) {
    $("#app").hidden = true;
    $("#auth").hidden = false;
    $("#loginForm").hidden = mode !== "login";
    $("#setupForm").hidden = mode !== "setup";
    var f = mode === "login" ? $("#loginForm") : $("#setupForm");
    var e = $(".auth-error", f); e.hidden = !err; e.textContent = err || "";
    var first = $("input", f); if (first) first.focus();
  }
  $("#loginForm").addEventListener("submit", function (e) {
    e.preventDefault();
    var f = e.target, btn = $("button", f);
    btn.disabled = true;
    api("login", { username: f.username.value, password: f.password.value }).then(function (r) {
      f.password.value = "";
      enter(r);
    }).catch(function (er) { showAuth("login", er.message); }).then(function () { btn.disabled = false; });
  });
  $("#setupForm").addEventListener("submit", function (e) {
    e.preventDefault();
    var f = e.target;
    if (f.password.value !== f.password2.value) { showAuth("setup", "Şifreler eşleşmiyor."); return; }
    api("setup", { key: f.key.value.trim(), name: f.name.value, username: f.username.value, email: f.email.value, password: f.password.value })
      .then(function (r) { f.reset(); enter(r); notice("Kurulum tamamlandı. Hoş geldiniz!"); })
      .catch(function (er) { showAuth("setup", er.message); });
  });
  function enter(r) {
    state.user = r.user; state.csrf = r.csrf;
    $("#auth").hidden = true; $("#app").hidden = false;
    $("#abUserName").textContent = r.user.name;
    $("#abAvatar").textContent = (r.user.name || "?").charAt(0).toUpperCase();
    $$("[data-admin]").forEach(function (n) { n.hidden = r.user.role !== "admin"; });
    route();
    refreshCounts();
  }
  $("#logoutBtn").addEventListener("click", function () {
    if (state.dirty && !confirm("Kaydedilmemiş değişiklikler kaybolacak. Çıkış yapılsın mı?")) return;
    state.dirty = false;
    api("logout").then(function () { location.hash = ""; showAuth("login"); });
  });
  function refreshCounts() {
    api("dashboard").then(function (r) {
      state.unread = r.counts.unread;
      ["#abMsgCount", "#menuMsgCount"].forEach(function (s) { var n = $(s); n.hidden = !r.counts.unread; n.textContent = r.counts.unread; });
    }).catch(function () {});
  }

  /* Üst bar açılır menüler */
  [["#abNewBtn", "#abNewMenu"], ["#abUserBtn", "#abUserMenu"]].forEach(function (p) {
    var b = $(p[0]), m = $(p[1]);
    b.addEventListener("click", function (e) { e.stopPropagation(); var o = m.hidden; $$(".ab-drop").forEach(function (x) { x.hidden = true; }); m.hidden = !o; b.setAttribute("aria-expanded", o ? "true" : "false"); });
  });
  document.addEventListener("click", function () { $$(".ab-drop").forEach(function (x) { x.hidden = true; }); });
  $("#menuToggle").addEventListener("click", function () { $("#app").classList.toggle("menu-open"); });

  /* ================= Yönlendirme ================= */
  var ROUTES = {};
  function route() {
    if (!state.user) return;
    var hash = location.hash.replace(/^#\/?/, "") || "dashboard";
    var parts = hash.split("?")[0].split("/");
    var q = new URLSearchParams(hash.split("?")[1] || "");
    var name = parts[0];
    var fn = ROUTES[name] || ROUTES.dashboard;
    if ((name === "users" || name === "settings") && state.user.role !== "admin") fn = ROUTES.dashboard;
    $$("#adminmenu a").forEach(function (a) { a.classList.toggle("current", a.getAttribute("data-route") === (ROUTES[name] ? name : "dashboard")); });
    $("#app").classList.remove("menu-open");
    var c = $("#content");
    c.innerHTML = "";
    state.dirty = false;
    fn(c, parts.slice(1), q);
    c.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }
  var lastHash = location.hash;
  window.addEventListener("hashchange", function () {
    if (state.dirty && !confirm("Kaydedilmemiş değişiklikler var. Sayfadan ayrılmak istiyor musunuz?")) {
      history.replaceState(null, "", lastHash); return;
    }
    lastHash = location.hash;
    route();
  });
  function title(text, extra) { return h("div", { class: "page-title" }, h("h1", { text: text }), extra || null); }
  function postbox(heading, body, extra) { return h("div", { class: "postbox" }, h("header", {}, h("h2", { text: heading, style: "font-size:14px" }), extra || null), h("div", { class: "inside" }, body)); }
  function loading() { return h("div", { class: "loading-row" }, "Yükleniyor…"); }

  /* ================= Başlangıç ================= */
  ROUTES.dashboard = function (c) {
    c.appendChild(title("Başlangıç"));
    var welcome = h("div", { class: "postbox welcome" },
      h("h2", { text: "DikkatDA yönetim paneline hoş geldiniz!" }),
      h("p", { text: "Sitenizin içeriklerini buradan yönetebilirsiniz." }),
      h("div", { class: "cols" },
        h("div", {}, h("h3", { text: "Hızlı başlangıç" }), h("a", { class: "button button-primary button-large", href: "#/home" }, "Ana sayfayı düzenle")),
        h("div", {}, h("h3", { text: "İçerik" }), h("ul", {}, h("li", {}, h("a", { href: "#/posts/new" }, "Yeni blog yazısı ekle")), h("li", {}, h("a", { href: "#/pages" }, "Sayfa metinlerini düzenle")), h("li", {}, h("a", { href: "#/media" }, "Görsel yükle")))),
        h("div", {}, h("h3", { text: "Diğer" }), h("ul", {}, h("li", {}, h("a", { href: "#/messages" }, "Gelen mesajları oku")), state.user.role === "admin" ? h("li", {}, h("a", { href: "#/settings" }, "İletişim bilgilerini güncelle")) : null, h("li", {}, h("a", { href: SITE, target: "_blank", rel: "noopener" }, "Siteyi görüntüle"))))));
    c.appendChild(welcome);
    var grid = h("div", { class: "dash-grid" }, loading());
    c.appendChild(grid);
    api("dashboard").then(function (r) {
      grid.innerHTML = "";
      var k = r.counts;
      var left = h("div", {}), right = h("div", {});
      left.appendChild(postbox("Bir bakışta", h("ul", { class: "glance" },
        h("li", {}, h("a", { href: "#/posts" }, icon("pen"), k.published + " yayında yazı")),
        h("li", {}, h("a", { href: "#/posts?status=draft" }, icon("file"), (k.posts - k.published) + " taslak")),
        h("li", {}, h("a", { href: "#/pages" }, icon("layers"), k.pages + " sayfa")),
        h("li", {}, h("a", { href: "#/media" }, icon("image"), k.media + " görsel")),
        h("li", {}, h("a", { href: "#/messages" }, icon("mail"), k.messages + " mesaj")),
        h("li", {}, h("a", { href: "#/messages?filter=unread" }, icon("message"), k.unread + " okunmamış")))));
      left.appendChild(quickDraft());
      right.appendChild(postbox("Son mesajlar", r.recentMessages.length ? h("ul", { class: "activity" }, r.recentMessages.map(function (m) {
        return h("li", {}, h("time", { text: fmtTime(m.t) }), h("a", { href: "#/messages?id=" + encodeURIComponent(m.id), style: m.read ? "" : "font-weight:600" }, m.name + " — " + m.subject));
      })) : h("p", { class: "desc", text: "Henüz mesaj yok. Sitedeki formlardan gelen mesajlar burada görünür." })));
      right.appendChild(postbox("Etkinlik", r.activity.length ? h("ul", { class: "activity" }, r.activity.map(function (a) {
        return h("li", {}, h("time", { text: fmtTime(a.t) }), h("span", {}, h("strong", { text: a.user }), " · " + a.action + (a.detail ? ": " + a.detail : "")));
      })) : h("p", { class: "desc", text: "Henüz etkinlik yok." })));
      grid.appendChild(left); grid.appendChild(right);
    }).catch(fail);
  };
  function quickDraft() {
    var t = h("input", { type: "text", placeholder: "Başlık" });
    var b = h("textarea", { rows: 4, placeholder: "Aklınızda ne var?" });
    var btn = h("button", { class: "button button-primary", type: "button", text: "Taslak olarak kaydet" });
    btn.onclick = function () {
      if (!t.value.trim()) { notice("Başlık girin.", "error"); return; }
      btn.disabled = true;
      api("posts.list").then(function (r) {
        var p = { title: t.value.trim(), slug: slugify(t.value), content: b.value.trim() ? "<p>" + esc(b.value.trim()).replace(/\n{2,}/g, "</p><p>").replace(/\n/g, "<br>") + "</p>" : "", excerpt: "", category: "Genel", cover: "thumb-4", date: today(), status: "draft" };
        return savePosts("posts.save", { post: p }, r.posts.concat([p]));
      }).then(function () { notice("Taslak kaydedildi. <a href=\"#/posts?status=draft\">Taslakları gör</a>"); t.value = ""; b.value = ""; })
        .catch(fail).then(function () { btn.disabled = false; });
    };
    return postbox("Hızlı taslak", h("div", {}, field("Başlık", t), field("İçerik", b), btn));
  }

  /* ================= Yazılar ================= */
  ROUTES.posts = function (c, parts, q) {
    if (parts[0] === "new" || parts[0] === "edit") return postEditor(c, parts[1]);
    var status = q.get("status") || "all", search = q.get("s") || "";
    c.appendChild(title("Yazılar", h("a", { class: "button", href: "#/posts/new" }, "Yeni ekle")));
    var box = h("div", {}, loading());
    c.appendChild(box);
    api("posts.list").then(function (r) {
      var all = r.posts, cnt = { all: all.length, publish: 0, draft: 0 };
      all.forEach(function (p) { cnt[p.status]++; });
      box.innerHTML = "";
      box.appendChild(h("ul", { class: "subsubsub" }, [["all", "Tümü"], ["publish", "Yayında"], ["draft", "Taslak"]].map(function (s) {
        return h("li", {}, h("a", { href: "#/posts?status=" + s[0], class: status === s[0] ? "current" : "" }, s[1] + " ", h("span", { class: "count", text: "(" + cnt[s[0]] + ")" })));
      })));
      var sInput = h("input", { type: "search", value: search, placeholder: "Yazılarda ara" });
      box.appendChild(h("div", { class: "tablenav" }, h("form", { class: "search", onsubmit: function (e) { e.preventDefault(); location.hash = "#/posts?status=" + status + "&s=" + encodeURIComponent(sInput.value); } }, sInput, h("button", { class: "button", text: "Ara" }))));
      var list = all.filter(function (p) { return (status === "all" || p.status === status) && (!search || p.title.toLocaleLowerCase("tr").indexOf(search.toLocaleLowerCase("tr")) > -1); });
      var tbody = h("tbody", {});
      if (!list.length) tbody.appendChild(h("tr", { class: "empty" }, h("td", { colspan: 4, text: "Yazı bulunamadı." })));
      list.forEach(function (p) {
        tbody.appendChild(h("tr", {},
          h("td", { class: "title-col" },
            h("strong", {}, h("a", { href: "#/posts/edit/" + p.id, text: p.title }), p.status === "draft" ? h("span", { class: "post-state", text: " — Taslak" }) : null),
            h("div", { class: "row-actions" },
              h("a", { href: "#/posts/edit/" + p.id, text: "Düzenle" }),
              p.status === "publish" ? h("a", { href: SITE + "blog/" + p.slug + ".html", target: "_blank", rel: "noopener", text: "Görüntüle" }) : null,
              h("button", { class: "button-link danger", type: "button", text: "Sil", onclick: function () { deletePost(p, all); } }))),
          h("td", { class: "hide-sm", text: p.author || "—" }),
          h("td", { class: "hide-sm", text: p.category || "—" }),
          h("td", {}, h("span", { class: "muted", text: p.status === "publish" ? "Yayımlandı" : "Son değişiklik" }), h("br"), fmtDate(p.date))));
      });
      box.appendChild(h("table", { class: "wp-list" }, h("thead", {}, h("tr", {}, h("th", { text: "Başlık" }), h("th", { class: "hide-sm", text: "Yazar" }), h("th", { class: "hide-sm", text: "Kategori" }), h("th", { text: "Tarih" }))), tbody));
    }).catch(fail);
  };
  function deletePost(p, all) {
    if (!confirm("“" + p.title + "” kalıcı olarak silinsin mi? Yazının sayfası siteden kaldırılır.")) return;
    savePosts("posts.delete", { id: p.id }, all.filter(function (x) { return x.id !== p.id; }))
      .then(function () { notice("Yazı silindi."); route(); refreshCounts(); }).catch(fail);
  }

  function toolbar(exec, extra) {
    var bar = h("div", { class: "toolbar", role: "toolbar", "aria-label": "Biçimlendirme" });
    var block = h("select", { "aria-label": "Paragraf biçimi" }, [["p", "Paragraf"], ["h2", "Başlık 2"], ["h3", "Başlık 3"], ["blockquote", "Alıntı"]].map(function (o) { return h("option", { value: o[0], text: o[1] }); }));
    block.onchange = function () { exec("formatBlock", "<" + block.value + ">"); };
    bar.appendChild(block);
    var btn = function (ic, titleText, cmd, val) { return h("button", { type: "button", title: titleText, "aria-label": titleText, onmousedown: function (e) { e.preventDefault(); }, onclick: function () { typeof cmd === "function" ? cmd() : exec(cmd, val); } }, typeof ic === "string" && ic.length < 3 ? h("b", { text: ic }) : ic); };
    bar.appendChild(h("span", { class: "sep" }));
    bar.appendChild(btn("B", "Kalın", "bold"));
    bar.appendChild(btn(h("i", { text: "I" }), "İtalik", "italic"));
    bar.appendChild(btn(h("u", { text: "U" }), "Altı çizili", "underline"));
    bar.appendChild(h("span", { class: "sep" }));
    bar.appendChild(btn("•", "Madde işaretli liste", "insertUnorderedList"));
    bar.appendChild(btn("1.", "Numaralı liste", "insertOrderedList"));
    bar.appendChild(h("span", { class: "sep" }));
    bar.appendChild(btn(icon("link"), "Bağlantı ekle", function () { var u = prompt("Bağlantı adresi (https://… ya da site içi sayfa):", "https://"); if (u && u !== "https://") exec("createLink", u); }));
    bar.appendChild(btn(icon("x"), "Bağlantıyı kaldır", "unlink"));
    bar.appendChild(btn("⌫", "Biçimlendirmeyi temizle", "removeFormat"));
    bar.appendChild(btn("↶", "Geri al", "undo"));
    bar.appendChild(btn("↷", "Yinele", "redo"));
    (extra || []).forEach(function (x) { bar.appendChild(x); });
    return bar;
  }

  function postEditor(c, id) {
    c.appendChild(loading());
    Promise.all([api("posts.list")]).then(function (r) {
      var all = r[0].posts;
      var orig = id ? all.filter(function (p) { return p.id === id; })[0] : null;
      if (id && !orig) { c.innerHTML = ""; c.appendChild(title("Yazı bulunamadı")); return; }
      var p = orig ? clone(orig) : { title: "", slug: "", content: "", excerpt: "", category: "", cover: "thumb-4", image: "", date: today(), status: "draft" };
      var slugTouched = !!orig;
      c.innerHTML = "";
      c.appendChild(title(orig ? "Yazıyı düzenle" : "Yeni yazı ekle", orig ? h("a", { class: "button", href: "#/posts/new" }, "Yeni ekle") : null));
      var mark = function () { setDirty(true); };

      var tIn = h("input", { type: "text", class: "title-input", placeholder: "Başlık ekleyin", value: p.title, "aria-label": "Başlık" });
      var slugIn = h("input", { type: "text", value: p.slug, "aria-label": "Kalıcı bağlantı" });
      tIn.addEventListener("input", function () { p.title = tIn.value; if (!slugTouched) { p.slug = slugify(tIn.value); slugIn.value = p.slug; } mark(); });
      slugIn.addEventListener("input", function () { slugTouched = true; p.slug = slugify(slugIn.value); mark(); });
      slugIn.addEventListener("blur", function () { slugIn.value = p.slug; });

      var rte = h("div", { class: "rte", contenteditable: "true", "data-placeholder": "Yazmaya başlayın…", role: "textbox", "aria-multiline": "true", "aria-label": "Yazı içeriği" });
      rte.innerHTML = p.content;
      var code = h("textarea", { class: "code-area", hidden: true, "aria-label": "HTML kodu" });
      var codeMode = false;
      var exec = function (cmd, val) { if (codeMode) return; rte.focus(); document.execCommand(cmd, false, val); mark(); };
      var codeBtn = h("button", { type: "button", title: "HTML kodu", "aria-label": "HTML kodu", text: "</>", onclick: function () {
        codeMode = !codeMode; codeBtn.classList.toggle("on", codeMode);
        if (codeMode) { code.value = sanitize(rte.innerHTML).replace(/(<\/(p|h2|h3|ul|ol|blockquote)>)/g, "$1\n"); code.hidden = false; rte.hidden = true; }
        else { rte.innerHTML = sanitize(code.value); code.hidden = true; rte.hidden = false; }
      } });
      var imgBtn = h("button", { type: "button", title: "Görsel ekle", "aria-label": "Görsel ekle", onmousedown: function (e) { e.preventDefault(); }, onclick: function () {
        var sel = window.getSelection(), range = sel.rangeCount && rte.contains(sel.anchorNode) ? sel.getRangeAt(0) : null;
        mediaPicker(function (m) { rte.focus(); if (range) { sel.removeAllRanges(); sel.addRange(range); } document.execCommand("insertHTML", false, '<img src="../' + esc(m.path) + '" alt="">'); mark(); });
      } }, icon("image"));
      rte.addEventListener("input", mark); code.addEventListener("input", mark);
      rte.addEventListener("paste", function (e) {
        var html = e.clipboardData.getData("text/html"), text = e.clipboardData.getData("text/plain");
        e.preventDefault();
        document.execCommand("insertHTML", false, html ? sanitize(html) : esc(text).replace(/\n{2,}/g, "</p><p>").replace(/\n/g, "<br>"));
      });

      var main = h("div", {}, tIn, h("div", { class: "permalink" }, "Kalıcı bağlantı: " + SITE + "blog/", slugIn, ".html"),
        toolbar(exec, [h("span", { class: "sep" }), imgBtn, h("span", { class: "grow" }), codeBtn]), rte, code,
        postbox("Özet", h("div", {}, (function () { var ex = h("textarea", { rows: 3, "aria-label": "Özet" }); ex.value = p.excerpt || ""; ex.oninput = function () { p.excerpt = ex.value; mark(); }; return ex; })(), h("p", { class: "desc", text: "Liste sayfalarında ve arama sonuçlarında görünen kısa açıklama (en fazla ~160 karakter)." }))));

      // Yan kutular
      var statusSel = h("select", {}, h("option", { value: "draft", text: "Taslak" }), h("option", { value: "publish", text: "Yayında" }));
      statusSel.value = p.status; statusSel.onchange = function () { p.status = statusSel.value; mark(); };
      var dateIn = h("input", { type: "date", value: p.date }); dateIn.onchange = function () { p.date = dateIn.value; mark(); };
      var save = function (publish) {
        p.title = tIn.value.trim();
        if (!p.title) { notice("Başlık boş olamaz.", "error"); tIn.focus(); return; }
        if (codeMode) rte.innerHTML = sanitize(code.value);
        p.content = sanitize(rte.innerHTML);
        if (!p.slug) p.slug = slugify(p.title);
        if (publish != null) p.status = publish ? "publish" : "draft";
        var others = all.filter(function (x) { return !orig || x.id !== orig.id; });
        if (others.some(function (x) { return x.slug === p.slug; })) { notice("Bu adres başka bir yazıda kullanılıyor; kalıcı bağlantıyı değiştirin.", "error"); return; }
        savePosts("posts.save", { post: p }, others.concat([p])).then(function (r) {
          setDirty(false);
          notice(p.status === "publish" ? 'Yazı yayımlandı. <a href="' + SITE + "blog/" + esc(r.post.slug) + '.html" target="_blank" rel="noopener">Yazıyı görüntüle</a>' : "Taslak kaydedildi.");
          location.hash = "#/posts/edit/" + r.post.id;
          if (orig) route();
        }).catch(fail);
      };
      var publishBox = h("div", { class: "postbox" }, h("h2", { text: "Yayımla" }),
        h("div", { class: "inside" },
          h("div", { class: "side-row" }, h("span", {}, "Durum:"), statusSel),
          h("div", { class: "side-row" }, h("span", {}, "Tarih:"), dateIn),
          orig && orig.status === "publish" ? h("div", { class: "side-row" }, h("a", { href: SITE + "blog/" + orig.slug + ".html", target: "_blank", rel: "noopener" }, "Yazıyı görüntüle ↗")) : null),
        h("div", { class: "major-actions" },
          orig ? h("button", { type: "button", class: "button-link danger", text: "Sil", onclick: function () { deletePost(orig, all); } }) : h("button", { type: "button", class: "button", text: "Taslak kaydet", onclick: function () { save(false); } }),
          h("button", { type: "button", class: "button button-primary", text: orig ? "Güncelle" : "Yayımla", onclick: function () { save(orig ? null : true); } })));
      var cats = []; all.forEach(function (x) { if (x.category && cats.indexOf(x.category) < 0) cats.push(x.category); });
      var catIn = h("input", { type: "text", value: p.category, list: "catList", placeholder: "Kategori adı" });
      catIn.oninput = function () { p.category = catIn.value.trim(); mark(); };
      var catBox = postbox("Kategori", h("div", {}, catIn, h("datalist", { id: "catList" }, cats.map(function (x) { return h("option", { value: x }); }))));
      var prev = h("div", { class: "cover-preview" });
      var paintCover = function () {
        prev.className = "cover-preview" + (p.image ? "" : " thumb " + p.cover);
        prev.style.backgroundImage = p.image ? "url('" + SITE + p.image.replace(/'/g, "%27") + "')" : "";
        prev.textContent = "";
        $$(".thumb-presets button", coverBox).forEach(function (b) { b.classList.toggle("on", !p.image && b.getAttribute("data-t") === p.cover); });
      };
      var coverBox = postbox("Öne çıkan görsel", h("div", { class: "cover-box" }, prev,
        h("div", { class: "thumb-presets" }, THUMBS.map(function (t) { return h("button", { type: "button", "data-t": t, title: "Hazır görsel", "aria-label": "Hazır görsel " + t, class: "thumb " + t, onclick: function () { p.cover = t; p.image = ""; paintCover(); mark(); } }); })),
        h("div", { class: "side-row" },
          h("button", { type: "button", class: "button", text: "Ortamdan seç", onclick: function () { mediaPicker(function (m) { p.image = m.path; paintCover(); mark(); }); } }),
          h("button", { type: "button", class: "button-link danger", text: "Kaldır", onclick: function () { p.image = ""; paintCover(); mark(); } }))));
      c.appendChild(h("div", { class: "edit-wrap" }, main, h("div", { class: "edit-side" }, publishBox, catBox, coverBox)));
      paintCover();
      document.addEventListener("keydown", function ks(e) {
        if (!document.body.contains(tIn)) { document.removeEventListener("keydown", ks); return; }
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") { e.preventDefault(); save(null); }
      });
      if (!orig) tIn.focus();
    }).catch(fail);
  }

  /* ================= Sayfalar ================= */
  var SECTIONS = [["", "Tümü"], ["hizmetler/", "Hizmetler"], ["cozumler/", "Çözümler"], ["sektorler/", "Sektörler"], ["ucretsiz-araclar/", "Araçlar"], ["bilgi-merkezi/", "Bilgi Merkezi"], ["blog/", "Blog"], ["kurumsal/", "Kurumsal"], ["_root", "Diğer"]];
  ROUTES.pages = function (c, parts, q) {
    if (parts[0] === "edit") return pageEditor(c, q.get("path"));
    var sec = q.get("sec") || "", search = q.get("s") || "";
    c.appendChild(title("Sayfalar"));
    c.appendChild(h("div", { class: "inline-notice" }, "Sayfa metinlerini görsel düzenleyiciyle değiştirebilirsiniz. Ana sayfa için ", h("a", { href: "#/home", text: "Ana Sayfa" }), ", blog yazıları için ", h("a", { href: "#/posts", text: "Yazılar" }), " bölümünü kullanın."));
    var box = h("div", {}, loading());
    c.appendChild(box);
    api("pages.list").then(function (r) {
      box.innerHTML = "";
      var inSec = function (p, s) { return !s || (s === "_root" ? p.path.indexOf("/") < 0 : p.path.indexOf(s) === 0); };
      box.appendChild(h("ul", { class: "subsubsub" }, SECTIONS.map(function (s) {
        var n = r.pages.filter(function (p) { return inSec(p, s[0]); }).length;
        return h("li", {}, h("a", { href: "#/pages?sec=" + s[0], class: sec === s[0] ? "current" : "" }, s[1] + " ", h("span", { class: "count", text: "(" + n + ")" })));
      })));
      var sInput = h("input", { type: "search", value: search, placeholder: "Sayfalarda ara" });
      box.appendChild(h("div", { class: "tablenav" }, h("form", { class: "search", onsubmit: function (e) { e.preventDefault(); location.hash = "#/pages?sec=" + sec + "&s=" + encodeURIComponent(sInput.value); } }, sInput, h("button", { class: "button", text: "Ara" }))));
      var sl = search.toLocaleLowerCase("tr");
      var list = r.pages.filter(function (p) { return inSec(p, sec) && (!sl || (p.title + " " + p.path).toLocaleLowerCase("tr").indexOf(sl) > -1); });
      var tbody = h("tbody", {});
      if (!list.length) tbody.appendChild(h("tr", { class: "empty" }, h("td", { colspan: 3, text: "Sayfa bulunamadı." })));
      list.forEach(function (p) {
        var special = p.path === "index.html" ? ["Ana Sayfa editöründe düzenlenir", "#/home"] : /^blog\/|^bilgi-merkezi\/(blog|index)\.html$/.test(p.path) ? ["Yazılar kaydedilince güncellenir", null] : null;
        tbody.appendChild(h("tr", {},
          h("td", { class: "title-col" }, h("strong", {}, h("a", { href: special && special[1] ? special[1] : "#/pages/edit?path=" + encodeURIComponent(p.path), text: p.title.replace(/ \| DikkatDA.*$/, "") })),
            special ? h("span", { class: "badge warn", text: special[0], style: "margin-left:6px" }) : null,
            h("div", { class: "row-actions" }, h("a", { href: special && special[1] ? special[1] : "#/pages/edit?path=" + encodeURIComponent(p.path), text: "Düzenle" }), h("a", { href: SITE + p.path, target: "_blank", rel: "noopener", text: "Görüntüle" }))),
          h("td", { class: "hide-sm muted", text: "/" + p.path }),
          h("td", { class: "hide-sm", text: fmtTime(p.modified) })));
      });
      box.appendChild(h("table", { class: "wp-list" }, h("thead", {}, h("tr", {}, h("th", { text: "Başlık" }), h("th", { class: "hide-sm", text: "Adres" }), h("th", { class: "hide-sm", text: "Son değişiklik" }))), tbody));
    }).catch(fail);
  };

  function pageEditor(c, path) {
    if (!path) { location.hash = "#/pages"; return; }
    if (path === "index.html") { location.hash = "#/home"; return; }
    c.appendChild(loading());
    api("page.get", { path: path }).then(function (r) {
      c.innerHTML = "";
      var raw = r.html, modified = r.modified, head = getHead(raw);
      c.appendChild(title("Sayfayı düzenle", h("a", { class: "button", href: SITE + path, target: "_blank", rel: "noopener" }, "Sayfayı görüntüle ↗")));
      if (/^blog\/|^bilgi-merkezi\/(blog|index)\.html$/.test(path)) c.appendChild(h("div", { class: "inline-notice warning" }, "Bu sayfa blog yazıları kaydedildiğinde yeniden oluşturulur; burada yaptığınız değişiklikler o sırada kaybolabilir."));
      var tIn = h("input", { type: "text", value: head.title }), dIn = h("textarea", { rows: 2 });
      dIn.value = head.desc;
      tIn.oninput = dIn.oninput = function () { setDirty(true); };
      var frame = h("iframe", { title: "Sayfa düzenleyici" });
      var code = h("textarea", { class: "code-area", hidden: true, "aria-label": "HTML kodu", style: "height:calc(100vh - 230px)" });
      var codeMode = false, doc = null;
      var exec = function (cmd, val) { if (!doc || codeMode) return; doc.execCommand(cmd, false, val); setDirty(true); };
      var codeBtn = h("button", { type: "button", text: "</>", title: "HTML kodu", "aria-label": "HTML kodu", onclick: function () {
        codeMode = !codeMode; codeBtn.classList.toggle("on", codeMode);
        var m = doc.querySelector("main");
        if (codeMode) { code.value = m.innerHTML; code.hidden = false; frame.hidden = true; }
        else { m.innerHTML = code.value; code.hidden = true; frame.hidden = false; }
      } });
      var imgBtn = h("button", { type: "button", title: "Görsel ekle", "aria-label": "Görsel ekle", onmousedown: function (e) { e.preventDefault(); }, onclick: function () {
        var depth = path.split("/").length - 1;
        mediaPicker(function (m) { frame.contentWindow.focus(); exec("insertHTML", '<img src="' + "../".repeat(depth) + esc(m.path) + '" alt="" style="max-width:100%;height:auto">'); });
      } }, icon("image"));
      var dir = path.indexOf("/") > -1 ? path.slice(0, path.lastIndexOf("/") + 1) : "";
      var src = raw.replace(/<script\b(?![^>]*application\/ld\+json)[^>]*>[\s\S]*?<\/script>/gi, "")
        .replace(/<head>/i, '<head><base href="' + SITE + dir + '"><style>.reveal{opacity:1!important;transform:none!important}main[contenteditable]{outline:none}main [hidden]{display:block!important;opacity:.5}main *:hover{outline:1px dashed rgba(255,107,26,.6);outline-offset:2px}.mega{display:none!important}</style>');
      frame.srcdoc = src;
      frame.onload = function () {
        doc = frame.contentDocument;
        var m = doc.querySelector("main");
        m.setAttribute("contenteditable", "true");
        m.addEventListener("input", function () { setDirty(true); });
        doc.addEventListener("click", function (e) { if (e.target.closest("a") && !e.target.closest("main")) e.preventDefault(); if (e.target.closest("a, button") && e.target.closest("main")) e.preventDefault(); }, true);
        doc.addEventListener("submit", function (e) { e.preventDefault(); }, true);
        doc.addEventListener("keydown", function (e) { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") { e.preventDefault(); save(); } });
      };
      var save = function () {
        if (!doc) return;
        var m = doc.querySelector("main");
        if (codeMode) m.innerHTML = code.value;
        m.removeAttribute("contenteditable");
        var inner = m.innerHTML;
        m.setAttribute("contenteditable", "true");
        var out = setHead(replaceMain(raw, inner), { title: tIn.value.trim(), desc: dIn.value.trim() });
        busy(true, "Kaydediliyor…");
        api("page.save", { path: path, html: out, modified: modified }).then(function (res) {
          busy(false); raw = out; modified = res.modified; setDirty(false);
          notice('Sayfa güncellendi. <a href="' + SITE + esc(path) + '" target="_blank" rel="noopener">Görüntüle</a>');
          loadRevs();
        }).catch(fail);
      };
      var revList = h("ul", { class: "rev-list" });
      var loadRevs = function () {
        api("page.revisions", { path: path }).then(function (rr) {
          revList.innerHTML = "";
          if (!rr.revisions.length) revList.appendChild(h("li", { class: "desc", text: "Henüz önceki sürüm yok." }));
          rr.revisions.forEach(function (v) {
            revList.appendChild(h("li", {}, h("span", { text: fmtTime(v.t) }), h("button", { type: "button", class: "button-link", text: "Geri yükle", onclick: function () {
              if (!confirm(fmtTime(v.t) + " tarihli sürüm geri yüklensin mi? Mevcut hâl de sürüm olarak saklanır.")) return;
              api("page.restore", { path: path, id: v.id }).then(function () { notice("Sürüm geri yüklendi."); state.dirty = false; route(); }).catch(fail);
            } })));
          });
        }).catch(function () {});
      };
      var side = h("div", { class: "edit-side" },
        h("div", { class: "postbox" }, h("h2", { text: "Yayımla" }), h("div", { class: "inside" }, h("p", { class: "desc", text: "/" + path }), h("p", { class: "desc", text: "Son değişiklik: " + fmtTime(modified) })),
          h("div", { class: "major-actions" }, h("a", { href: "#/pages", text: "Listeye dön" }), h("button", { type: "button", class: "button button-primary", text: "Güncelle", onclick: save }))),
        postbox("SEO", h("div", {}, field("Sayfa başlığı", tIn, "Google sonuçlarında görünen başlık (~60 karakter)."), field("Açıklama", dIn, "~155 karakter."))),
        postbox("Önceki sürümler", revList));
      var main = h("div", {},
        h("div", { class: "editor-tip" }, icon("pen"), "Sayfadaki metinlere tıklayıp doğrudan yazabilirsiniz. Üst ve alt menü bu ekrandan değişmez."),
        toolbar(exec, [h("span", { class: "sep" }), imgBtn, h("span", { class: "grow" }), codeBtn]),
        h("div", { class: "frame-wrap" }, frame, code));
      c.appendChild(h("div", { class: "edit-wrap" }, main, side));
      loadRevs();
    }).catch(fail);
  }

  /* ================= Ana sayfa ================= */
  var L = function (k, l, x) { return Object.assign({ k: k, l: l, t: "text" }, x || {}); };
  var LINK = function (k, l) { return L(k, l || "Bağlantı", { hint: "Site içi sayfa (ör. teklif-al.html), #bölüm ya da https://…" }); };
  var HOME_SECTIONS = [
    { key: "seo", label: "SEO", icon: "search", fields: [L("title", "Sayfa başlığı"), L("description", "Açıklama", { t: "textarea" })] },
    { key: "hero", label: "Üst alan", icon: "monitor", toggle: true, sel: ".hero", fields: [L("badge", "Rozet metni"), L("title1", "Başlık – 1. satır"), L("title2", "Başlık – 2. satır", { hint: "Sonuna turuncu nokta otomatik eklenir." }), L("lead", "Alt metin", { t: "textarea" }),
      { k: "primary", l: "Birincil buton", t: "group", fields: [L("text", "Metin"), LINK("link")] }, { k: "secondary", l: "İkincil buton", t: "group", fields: [L("text", "Metin"), LINK("link")] },
      { k: "stats", l: "İstatistikler", t: "list", item: "İstatistik", tk: "label", max: 4, fields: [L("value", "Değer"), L("label", "Etiket")] }] },
    { key: "services", label: "Hizmet kartları", icon: "grid", toggle: true, sel: "#hizmetler", fields: [L("title", "Başlık"), L("accent", "Turuncu kelime(ler)"),
      { k: "items", l: "Kartlar", t: "list", item: "Kart", tk: "title", fields: [L("title", "Başlık"), L("text", "Açıklama"), { k: "icon", l: "İkon", t: "icon" }, LINK("link")] },
      { k: "cta", l: "Son kart (çağrı)", t: "group", toggle: true, fields: [L("title", "Başlık"), L("text", "Açıklama"), LINK("link")] }] },
    { key: "free", label: "Ücretsiz fırsatlar", icon: "sparkles", toggle: true, sel: "#ucretsiz-firsatlar", fields: [L("title", "Başlık"), L("accent", "Turuncu kelime(ler)"), L("text", "Açıklama"),
      { k: "items", l: "Kartlar", t: "list", item: "Kart", tk: "label", max: 6, fields: [L("label", "Metin", { t: "textarea", hint: "Satır atlamak için Enter." }), { k: "icon", l: "İkon", t: "icon" }, LINK("link")] }] },
    { key: "sectors", label: "Sektörler", icon: "factory", toggle: true, sel: "#sektorler", fields: [L("title", "Başlık"), L("accent", "Turuncu kelime(ler)"), L("text", "Açıklama"),
      { k: "items", l: "Sektörler", t: "list", item: "Sektör", tk: "label", max: 9, fields: [L("label", "Ad"), { k: "icon", l: "İkon", t: "icon" }, LINK("link")] }] },
    { key: "process", label: "Nasıl çalışıyoruz", icon: "refresh", toggle: true, sel: "#surec", fields: [L("title", "Başlık"), L("accent", "Turuncu kelime(ler)"), L("text", "Açıklama"),
      { k: "items", l: "Adımlar", t: "list", item: "Adım", tk: "title", max: 4, fields: [L("title", "Başlık"), L("text", "Açıklama", { t: "textarea" }), { k: "icon", l: "İkon", t: "icon" }] }] },
    { key: "refs", label: "Referanslar", icon: "briefcase", toggle: true, sel: "#referanslar", fields: [L("title", "Başlık"), L("accent", "Turuncu kısım"), L("text", "Alt metin"), LINK("link", "“Tümü” bağlantısı"),
      { k: "items", l: "Projeler", t: "list", item: "Proje", tk: "title", max: 3, fields: [{ k: "image", l: "Görsel", t: "image" }, L("title", "Başlık"), L("subtitle", "Alt başlık")] }] },
    { key: "blog", label: "Blog", icon: "file", toggle: true, sel: "#referanslar", fields: [L("title", "Başlık"), L("text", "Alt metin"), LINK("link", "“Tümü” bağlantısı"),
      { k: "items", l: "Yazılar", t: "list", item: "Yazı", tk: "title", max: 2, fields: [{ k: "image", l: "Görsel", t: "image" }, L("title", "Başlık"), LINK("link")] }] },
    { key: "cta", label: "Alt çağrı bandı", icon: "send", toggle: true, sel: ".cta-banner", fields: [L("title1", "Başlık – 1. satır"), L("title2", "Başlık – 2. satır"), L("accent", "Turuncu kelime(ler)"), L("text", "Açıklama", { t: "textarea" }), { k: "button", l: "Buton", t: "group", fields: [L("text", "Metin"), LINK("link")] }] },
  ];
  ROUTES.home = function (c) {
    c.appendChild(loading());
    api("home.get").then(function (r) {
      var data = JSON.parse(r.json), saved = clone(data), page = r.html, modified = r.modified, cur = "hero";
      c.innerHTML = "";
      var saveBtn = h("button", { class: "button button-primary", type: "button", text: "Kaydet ve yayınla", disabled: true });
      var prevBtn = h("button", { class: "button", type: "button", text: "Önizleme" });
      c.appendChild(title("Ana Sayfa", [prevBtn, saveBtn, h("a", { class: "button", href: SITE, target: "_blank", rel: "noopener" }, "Siteyi aç ↗")]));
      var nav = h("div", { class: "home-nav" }), form = h("div", {}), frame = h("iframe", { title: "Ana sayfa önizlemesi" });
      var wrap = h("div", { class: "home-wrap" }, nav, form, h("div", { class: "home-preview" }, frame));
      c.appendChild(wrap);
      prevBtn.onclick = function () { wrap.classList.toggle("show-preview"); fit(); };
      var timer;
      var changed = function () { var d = JSON.stringify(data) !== JSON.stringify(saved); setDirty(d); saveBtn.disabled = !d; clearTimeout(timer); timer = setTimeout(preview, 350); paintNav(); };
      var previewY = 0;
      function preview(first) {
        try { previewY = frame.contentWindow.scrollY; } catch (e) {}
        var html = H.applyToPage(page, data).replace(/<head>/i, '<head><base href="' + SITE + '"><style>.reveal{opacity:1!important;transform:none!important}</style><script>document.addEventListener("click",function(e){if(e.target.closest("a"))e.preventDefault()},true)<\/script>');
        frame.onload = function () { try { if (first) scrollTo(cur); else frame.contentWindow.scrollTo(0, previewY); } catch (e) {} };
        frame.srcdoc = html;
      }
      function scrollTo(key) {
        var s = HOME_SECTIONS.filter(function (x) { return x.key === key; })[0];
        try { var t = s.sel && frame.contentDocument.querySelector(s.sel); if (t) frame.contentWindow.scrollTo({ top: t.offsetTop - 90, behavior: "smooth" }); } catch (e) {}
      }
      function fit() {
        var box = frame.parentNode;
        if (!box.clientWidth) return;
        var s = box.clientWidth / 1280;
        frame.style.transform = "scale(" + s + ")"; frame.style.height = (box.clientHeight / s) + "px";
      }
      if ("ResizeObserver" in window) new ResizeObserver(fit).observe(frame.parentNode);
      function paintNav() {
        nav.innerHTML = "";
        HOME_SECTIONS.forEach(function (s) {
          nav.appendChild(h("button", { type: "button", class: s.key === cur ? "on" : "", onclick: function () { cur = s.key; paintNav(); renderForm(); scrollTo(s.key); } },
            icon(s.icon), s.label, s.toggle && data[s.key] && data[s.key].show === false ? h("span", { class: "off", text: "gizli" }) : null));
        });
      }
      function renderForm() {
        var s = HOME_SECTIONS.filter(function (x) { return x.key === cur; })[0];
        if (!data[s.key]) data[s.key] = {};
        var obj = data[s.key];
        form.innerHTML = "";
        var head = h("header", {}, h("h2", { text: s.label, style: "font-size:14px" }));
        if (s.toggle) head.appendChild(sw("Bölümü göster", obj.show !== false, function (v) { obj.show = v; changed(); }));
        var inside = h("div", { class: "inside" });
        s.fields.forEach(function (f) { inside.appendChild(buildField(f, obj, changed)); });
        form.appendChild(h("div", { class: "postbox" }, head, inside));
      }
      saveBtn.onclick = function () {
        if (!data.seo || !data.seo.title) { notice("SEO başlığı boş olamaz.", "error"); return; }
        var html = H.applyToPage(page, data);
        busy(true, "Kaydediliyor…");
        api("home.save", { json: JSON.stringify(data, null, 2) + "\n", html: html, modified: modified }).then(function (res) {
          busy(false); page = html; modified = res.modified; saved = clone(data); setDirty(false); saveBtn.disabled = true;
          notice('Ana sayfa yayınlandı. <a href="' + SITE + '" target="_blank" rel="noopener">Görüntüle</a>');
        }).catch(fail);
      };
      paintNav(); renderForm(); preview(true); fit();
    }).catch(fail);
  };
  function sw(label, val, onChange) {
    var i = h("input", { type: "checkbox" }); i.checked = val;
    i.onchange = function () { onChange(i.checked); };
    return h("label", { class: "switch" }, i, h("span", { class: "track" }), label);
  }
  function buildField(f, obj, changed) {
    if (f.t === "group") {
      if (!obj[f.k]) obj[f.k] = {};
      var g = obj[f.k], fs = h("fieldset", { class: "group" }, h("legend", { text: f.l }));
      if (f.toggle) fs.appendChild(h("div", { style: "margin-bottom:10px" }, sw("Göster", g.show !== false, function (v) { g.show = v; changed(); })));
      f.fields.forEach(function (x) { fs.appendChild(buildField(x, g, changed)); });
      return fs;
    }
    if (f.t === "list") {
      if (!Array.isArray(obj[f.k])) obj[f.k] = [];
      var arr = obj[f.k], box = h("div", { class: "list-items" });
      var render = function (open) {
        box.innerHTML = "";
        box.appendChild(h("div", { class: "list-head" }, h("span", { text: f.l + " (" + arr.length + (f.max ? "/" + f.max : "") + ")" })));
        arr.forEach(function (it, i) {
          var t = h("span", { class: "t", text: String(it[f.tk] || f.item + " " + (i + 1)).replace(/\n/g, " ") });
          var stop = function (fn) { return function (e) { e.stopPropagation(); fn(); }; };
          var item = h("div", { class: "list-item" + (i === open ? " open" : "") });
          var hd = h("div", { class: "li-head", role: "button", tabindex: 0, onclick: function () { item.classList.toggle("open"); }, onkeydown: function (e) { if (e.key === "Enter") item.classList.toggle("open"); } }, h("span", { class: "badge", text: i + 1 }), t,
            h("button", { type: "button", class: "icon-btn", title: "Yukarı", "aria-label": "Yukarı taşı", disabled: i === 0, onclick: stop(function () { arr.splice(i - 1, 0, arr.splice(i, 1)[0]); changed(); render(i - 1); }) }, "↑"),
            h("button", { type: "button", class: "icon-btn", title: "Aşağı", "aria-label": "Aşağı taşı", disabled: i === arr.length - 1, onclick: stop(function () { arr.splice(i + 1, 0, arr.splice(i, 1)[0]); changed(); render(i + 1); }) }, "↓"),
            h("button", { type: "button", class: "icon-btn", title: "Sil", "aria-label": "Sil", onclick: stop(function () { if (confirm("Silinsin mi?")) { arr.splice(i, 1); changed(); render(-1); } }) }, icon("x")));
          var bd = h("div", { class: "li-body" });
          f.fields.forEach(function (x) { var n = buildField(x, it, function () { changed(); t.textContent = String(it[f.tk] || f.item + " " + (i + 1)).replace(/\n/g, " "); }); bd.appendChild(n); });
          item.appendChild(hd); item.appendChild(bd); box.appendChild(item);
        });
        if (!f.max || arr.length < f.max) box.appendChild(h("button", { type: "button", class: "button", text: "+ " + f.item + " ekle", onclick: function () {
          var n = {}; f.fields.forEach(function (x) { n[x.k] = x.t === "icon" ? "check" : ""; }); arr.push(n); changed(); render(arr.length - 1);
        } }));
      };
      render(-1);
      return box;
    }
    if (f.t === "icon") {
      var prev = h("span", { class: "prev" }, icon(obj[f.k] || "check")), nm = h("code", { text: obj[f.k] || "check" });
      return h("div", { class: "field" }, h("span", { text: f.l }), h("div", { class: "icon-pick" }, prev, nm, h("button", { type: "button", class: "button", text: "Değiştir", onclick: function () {
        iconPicker(obj[f.k], function (n) { obj[f.k] = n; prev.innerHTML = ""; prev.appendChild(icon(n)); nm.textContent = n; changed(); });
      } })));
    }
    if (f.t === "image") {
      var thumb = h("div", { class: "cover-preview", style: "width:120px;aspect-ratio:4/3" });
      var paint = function () { var v = obj[f.k]; thumb.style.backgroundImage = v ? "url('" + (/^https?:/.test(v) ? v : SITE + v).replace(/'/g, "%27") + "')" : ""; thumb.textContent = v ? "" : "Varsayılan"; };
      paint();
      return h("div", { class: "field" }, h("span", { text: f.l }), h("div", { class: "side-row", style: "justify-content:flex-start" }, thumb,
        h("button", { type: "button", class: "button", text: "Ortamdan seç", onclick: function () { mediaPicker(function (m) { obj[f.k] = m.path; paint(); changed(); }); } }),
        h("button", { type: "button", class: "button-link danger", text: "Kaldır", onclick: function () { obj[f.k] = ""; paint(); changed(); } })));
    }
    var inp = f.t === "textarea" ? h("textarea", { rows: 3 }) : h("input", { type: "text" });
    inp.value = obj[f.k] == null ? "" : obj[f.k];
    inp.oninput = function () { obj[f.k] = inp.value; changed(); };
    return field(f.l, inp, f.hint);
  }
  function iconPicker(cur, cb) {
    var q = h("input", { type: "search", placeholder: "İkon ara…" }), grid = h("div", { class: "icon-grid" });
    var close;
    var paint = function () {
      grid.innerHTML = "";
      (window.ADMIN_ICONS || []).filter(function (n) { return !q.value || n.indexOf(q.value.toLowerCase()) > -1; }).forEach(function (n) {
        grid.appendChild(h("button", { type: "button", title: n, "aria-label": n, class: n === cur ? "on" : "", onclick: function () { cb(n); close(); } }, icon(n)));
      });
    };
    q.oninput = paint; paint();
    close = modal("İkon seç", h("div", {}, h("div", { class: "field" }, q), grid), { small: true });
  }

  /* ================= Ortam ================= */
  function uploadFiles(files, done) {
    var list = Array.prototype.slice.call(files);
    var next = function () {
      var f = list.shift();
      if (!f) { busy(false); done && done(); return; }
      busy(true, "Yükleniyor: " + f.name);
      var fd = new FormData(); fd.append("file", f);
      api("media.upload", fd).then(function () { next(); }).catch(function (e) { notice(esc(f.name) + ": " + esc(e.message), "error"); next(); });
    };
    next();
  }
  function dropzone(onDone) {
    var file = h("input", { type: "file", accept: "image/jpeg,image/png,image/webp,image/gif", multiple: true, hidden: true });
    file.onchange = function () { uploadFiles(file.files, onDone); file.value = ""; };
    var dz = h("div", { class: "dropzone" }, h("p", { text: "Yüklemek için dosyaları buraya bırakın" }), h("p", { class: "desc", text: "veya" }), h("button", { type: "button", class: "button button-large", text: "Dosya seçin", onclick: function () { file.click(); } }), h("p", { class: "desc", text: "JPG, PNG, WEBP, GIF · en fazla 5 MB", style: "margin-top:10px" }), file);
    dz.addEventListener("dragover", function (e) { e.preventDefault(); dz.classList.add("over"); });
    dz.addEventListener("dragleave", function () { dz.classList.remove("over"); });
    dz.addEventListener("drop", function (e) { e.preventDefault(); dz.classList.remove("over"); uploadFiles(e.dataTransfer.files, onDone); });
    return dz;
  }
  ROUTES.media = function (c) {
    var dz = dropzone(function () { route(); });
    dz.hidden = true;
    c.appendChild(title("Ortam kütüphanesi", h("button", { class: "button", type: "button", text: "Yeni dosya ekle", onclick: function () { dz.hidden = !dz.hidden; } })));
    c.appendChild(dz);
    var grid = h("div", { class: "media-grid" }, loading());
    c.appendChild(grid);
    api("media.list").then(function (r) {
      grid.innerHTML = "";
      if (!r.media.length) { dz.hidden = false; grid.appendChild(h("p", { class: "desc", text: "Henüz görsel yüklenmemiş." })); }
      r.media.forEach(function (m) {
        grid.appendChild(h("button", { type: "button", class: "media-item", style: "background-image:url('" + SITE + m.path + "')", title: m.name, onclick: function () { mediaDetail(m); } }, h("span", { text: m.name })));
      });
    }).catch(fail);
  };
  function mediaDetail(m) {
    var url = SITE + m.path;
    var urlIn = h("input", { type: "text", readonly: true, value: url });
    var close = modal("Ek ayrıntıları", h("div", { class: "media-detail" }, h("img", { src: url, alt: "" }),
      h("div", {},
        h("p", {}, h("strong", { text: m.name })),
        h("p", { class: "desc", text: fmtTime(m.t) + " · " + fmtSize(m.size) + (m.w ? " · " + m.w + "×" + m.h + " px" : "") }),
        field("Dosya adresi", h("div", { class: "copy-row" }, urlIn, h("button", { type: "button", class: "button", text: "Kopyala", onclick: function () { urlIn.select(); navigator.clipboard && navigator.clipboard.writeText(url); notice("Adres kopyalandı."); } }))),
        h("p", {}, h("a", { href: url, target: "_blank", rel: "noopener", text: "Dosyayı aç ↗" })),
        h("div", { class: "modal-foot", style: "justify-content:flex-start" }, h("button", { type: "button", class: "button-link danger", text: "Kalıcı olarak sil", onclick: function () {
          if (!confirm(m.name + " kalıcı olarak silinsin mi? Bu görseli kullanan sayfalarda görsel görünmez olur.")) return;
          api("media.delete", { name: m.name }).then(function () { close(); notice("Görsel silindi."); route(); }).catch(fail);
        } })))));
  }
  function mediaPicker(cb) {
    var grid = h("div", { class: "media-grid" }, loading()), chosen = null, close;
    var useBtn = h("button", { type: "button", class: "button button-primary", text: "Seç", disabled: true, onclick: function () { close(); cb(chosen); } });
    var load = function () {
      api("media.list").then(function (r) {
        grid.innerHTML = "";
        if (!r.media.length) grid.appendChild(h("p", { class: "desc", text: "Henüz görsel yok; yukarıdan yükleyin." }));
        r.media.forEach(function (m) {
          var b = h("button", { type: "button", class: "media-item", style: "background-image:url('" + SITE + m.path + "')", title: m.name, onclick: function () { $$(".media-item", grid).forEach(function (x) { x.classList.remove("on"); }); b.classList.add("on"); chosen = m; useBtn.disabled = false; }, ondblclick: function () { close(); cb(m); } }, h("span", { text: m.name }));
          grid.appendChild(b);
        });
      }).catch(fail);
    };
    close = modal("Görsel seç", h("div", {}, dropzone(load), grid, h("div", { class: "modal-foot" }, useBtn)));
    load();
  }

  /* ================= Mesajlar ================= */
  ROUTES.messages = function (c, parts, q) {
    var filter = q.get("filter") || "all", openId = q.get("id");
    c.appendChild(title("Mesajlar"));
    var box = h("div", {}, loading());
    c.appendChild(box);
    api("messages.list").then(function (r) {
      var all = r.messages;
      box.innerHTML = "";
      var unread = all.filter(function (m) { return !m.read; }).length;
      box.appendChild(h("ul", { class: "subsubsub" }, [["all", "Tümü", all.length], ["unread", "Okunmamış", unread]].map(function (s) {
        return h("li", {}, h("a", { href: "#/messages?filter=" + s[0], class: filter === s[0] ? "current" : "" }, s[1] + " ", h("span", { class: "count", text: "(" + s[2] + ")" })));
      })));
      var list = all.filter(function (m) { return filter === "all" || !m.read; });
      var bulk = h("select", { "aria-label": "Toplu işlemler" }, h("option", { value: "", text: "Toplu işlemler" }), h("option", { value: "read", text: "Okundu işaretle" }), h("option", { value: "unread", text: "Okunmadı işaretle" }), h("option", { value: "delete", text: "Kalıcı olarak sil" }));
      var checks = [];
      box.appendChild(h("div", { class: "tablenav" }, bulk, h("button", { class: "button", type: "button", text: "Uygula", onclick: function () {
        var ids = checks.filter(function (x) { return x.el.checked; }).map(function (x) { return x.id; });
        if (!bulk.value || !ids.length) return;
        if (bulk.value === "delete" && !confirm(ids.length + " mesaj kalıcı olarak silinsin mi?")) return;
        (bulk.value === "delete" ? api("messages.delete", { ids: ids }) : api("messages.update", { ids: ids, read: bulk.value === "read" }))
          .then(function () { notice("İşlem uygulandı."); route(); refreshCounts(); }).catch(fail);
      } })));
      var detail = h("div", { class: "postbox msg-detail" }, h("div", { class: "inside" }, h("p", { class: "desc", text: "Okumak için bir mesaj seçin." })));
      var tbody = h("tbody", {});
      var allCheck = h("input", { type: "checkbox", "aria-label": "Tümünü seç", onchange: function () { checks.forEach(function (x) { x.el.checked = allCheck.checked; }); } });
      if (!list.length) tbody.appendChild(h("tr", { class: "empty" }, h("td", { colspan: 4, text: all.length ? "Okunmamış mesaj yok." : "Henüz mesaj yok. Sitedeki formlardan gelen mesajlar burada görünür." })));
      list.forEach(function (m) {
        var cb = h("input", { type: "checkbox", "aria-label": "Seç" }); checks.push({ id: m.id, el: cb });
        var tr = h("tr", { class: m.read ? "" : "unread" },
          h("th", { class: "check-col" }, cb),
          h("td", { class: "title-col" }, h("strong", {}, h("a", { href: "#", text: m.name, onclick: function (e) { e.preventDefault(); show(m, tr); } })), h("div", { class: "muted", text: m.email })),
          h("td", { class: "hide-sm" }, m.subject),
          h("td", { text: fmtTime(m.t) }));
        tbody.appendChild(tr);
        if (openId === m.id) setTimeout(function () { show(m, tr); });
      });
      function show(m, tr) {
        var ins = detail.querySelector(".inside"); ins.innerHTML = "";
        var rows = [["Konu", m.subject], ["Ad Soyad", m.name], ["E-posta", h("a", { href: "mailto:" + m.email, text: m.email })], ["Telefon", m.phone ? h("a", { href: "tel:" + m.phone.replace(/[^\d+]/g, ""), text: m.phone }) : ""], ["Firma", m.company], ["Tarih", fmtTime(m.t)], ["Sayfa", m.page]];
        Object.keys(m.extra || {}).forEach(function (k) { rows.push([k.charAt(0).toUpperCase() + k.slice(1), m.extra[k]]); });
        ins.appendChild(h("h2", { text: m.subject, style: "font-size:16px;margin-bottom:12px" }));
        ins.appendChild(h("dl", {}, rows.filter(function (x) { return x[1]; }).map(function (x) { return [h("dt", { text: x[0] }), h("dd", {}, x[1])]; })));
        if (m.message) ins.appendChild(h("div", { class: "msg-body", text: m.message }));
        if (m.attachment) ins.appendChild(h("p", {}, h("button", { type: "button", class: "button", text: "Eki indir: " + m.attachment.name, onclick: function () {
          api("messages.attachment", { file: m.attachment.file }, { blob: true }).then(function (b) { var a = h("a", { href: URL.createObjectURL(b), download: m.attachment.name }); document.body.appendChild(a); a.click(); a.remove(); }).catch(fail);
        } })));
        ins.appendChild(h("div", { class: "side-row" },
          h("a", { class: "button button-primary", href: "mailto:" + encodeURIComponent(m.email) + "?subject=" + encodeURIComponent("Re: " + m.subject) }, "E-postayla yanıtla"),
          h("button", { type: "button", class: "button-link danger", text: "Sil", onclick: function () { if (confirm("Mesaj kalıcı olarak silinsin mi?")) api("messages.delete", { ids: [m.id] }).then(function () { notice("Mesaj silindi."); route(); refreshCounts(); }).catch(fail); } })));
        if (!m.read) { m.read = true; tr.classList.remove("unread"); api("messages.update", { ids: [m.id], read: true }).then(refreshCounts).catch(function () {}); }
        if (innerWidth < 960) detail.scrollIntoView({ behavior: "smooth" });
      }
      box.appendChild(h("div", { class: "msg-wrap" }, h("table", { class: "wp-list" }, h("thead", {}, h("tr", {}, h("th", { class: "check-col" }, allCheck), h("th", { text: "Gönderen" }), h("th", { class: "hide-sm", text: "Konu" }), h("th", { text: "Tarih" }))), tbody), detail));
    }).catch(fail);
  };

  /* ================= Kullanıcılar ================= */
  ROUTES.users = function (c, parts) {
    c.appendChild(title("Kullanıcılar", h("button", { class: "button", type: "button", text: "Yeni ekle", onclick: function () { userForm(null); } })));
    var box = h("div", {}, loading());
    c.appendChild(box);
    api("users.list").then(function (r) {
      box.innerHTML = "";
      var tbody = h("tbody", {});
      r.users.forEach(function (u) {
        tbody.appendChild(h("tr", {},
          h("td", { class: "title-col" }, h("strong", {}, h("a", { href: "#", text: u.username, onclick: function (e) { e.preventDefault(); userForm(u); } })), u.disabled ? h("span", { class: "post-state", text: " — Pasif" }) : null,
            h("div", { class: "row-actions" }, h("button", { type: "button", class: "button-link", text: "Düzenle", onclick: function () { userForm(u); } }),
              u.id !== state.user.id ? h("button", { type: "button", class: "button-link danger", text: "Sil", onclick: function () { if (confirm(u.username + " silinsin mi?")) api("users.delete", { id: u.id }).then(function () { notice("Kullanıcı silindi."); route(); }).catch(fail); } }) : null)),
          h("td", { text: u.name }), h("td", { class: "hide-sm" }, h("a", { href: "mailto:" + u.email, text: u.email })),
          h("td", {}, h("span", { class: "badge " + (u.role === "admin" ? "accent" : ""), text: u.role === "admin" ? "Yönetici" : "Editör" })),
          h("td", { class: "hide-sm", text: fmtTime(u.lastLogin) })));
      });
      box.appendChild(h("table", { class: "wp-list" }, h("thead", {}, h("tr", {}, h("th", { text: "Kullanıcı adı" }), h("th", { text: "Ad" }), h("th", { class: "hide-sm", text: "E-posta" }), h("th", { text: "Rol" }), h("th", { class: "hide-sm", text: "Son giriş" }))), tbody));
      box.appendChild(h("p", { class: "desc", text: "Yönetici: tüm bölümler. Editör: yazılar, sayfalar, ana sayfa, ortam ve mesajlar (kullanıcı ve ayar yönetimi hariç)." }));
      box.appendChild(storageInfo());
      if (parts[0] === "new") userForm(null);
    }).catch(fail);
  };
  function userForm(u) {
    var f = { username: h("input", { type: "text", value: u ? u.username : "", autocomplete: "off" }), name: h("input", { type: "text", value: u ? u.name : "" }), email: h("input", { type: "email", value: u ? u.email : "" }),
      role: h("select", {}, h("option", { value: "editor", text: "Editör" }), h("option", { value: "admin", text: "Yönetici" })), password: h("input", { type: "password", autocomplete: "new-password" }) };
    f.role.value = u ? u.role : "editor";
    var dis = h("input", { type: "checkbox" }); dis.checked = !!(u && u.disabled);
    var close = modal(u ? "Kullanıcıyı düzenle" : "Yeni kullanıcı ekle", h("form", { onsubmit: function (e) {
      e.preventDefault();
      api("users.save", { id: u ? u.id : "", username: f.username.value, name: f.name.value, email: f.email.value, role: f.role.value, password: f.password.value, disabled: dis.checked })
        .then(function () { close(); notice("Kullanıcı kaydedildi."); if (location.hash.indexOf("#/users") === 0) { history.replaceState(null, "", "#/users"); route(); } }).catch(fail);
    } }, field("Kullanıcı adı", f.username), field("Ad", f.name), field("E-posta", f.email), field("Rol", f.role),
      field(u ? "Yeni şifre" : "Şifre", f.password, u ? "Değiştirmek istemiyorsanız boş bırakın. En az 10 karakter." : "En az 10 karakter. Kullanıcıya güvenli bir yoldan iletin."),
      u ? h("label", { class: "check" }, dis, "Hesabı pasifleştir (giriş yapamaz)") : null,
      h("div", { class: "modal-foot" }, h("button", { class: "button button-primary", type: "submit", text: u ? "Kaydet" : "Kullanıcı ekle" }))), { small: true });
  }

  /* ================= Ayarlar ================= */
  ROUTES.settings = function (c) {
    c.appendChild(title("Genel ayarlar"));
    var box = h("div", {}, loading());
    c.appendChild(box);
    api("settings.get").then(function (r) {
      var s = r.settings;
      box.innerHTML = "";
      var inp = {};
      var row = function (k, label, type, desc) { inp[k] = h("input", { type: type || "text", value: s[k] || "" }); return h("tr", {}, h("th", {}, h("label", { for: "s_" + k, text: label })), h("td", {}, (inp[k].id = "s_" + k, inp[k]), desc ? h("p", { class: "desc", text: desc }) : null)); };
      var soc = {};
      var form = h("form", { onsubmit: function (e) {
        e.preventDefault();
        var body = { siteName: inp.siteName.value, phone: inp.phone.value, email: inp.email.value, address: inp.address.value, notifyEmail: inp.notifyEmail.value, socials: {} };
        Object.keys(soc).forEach(function (k) { body.socials[k] = soc[k].value.trim(); });
        busy(true, "Sayfalar güncelleniyor…");
        api("settings.save", body).then(function (res) { busy(false); notice("Ayarlar kaydedildi." + (res.changedPages ? " " + res.changedPages + " sayfa güncellendi." : "")); }).catch(fail);
      } },
        h("div", { class: "inline-notice" }, "Telefon, e-posta, adres ve sosyal medya bağlantıları değiştirildiğinde sitedeki tüm sayfalarda otomatik olarak güncellenir."),
        h("div", { class: "postbox" }, h("h2", { text: "Site ve iletişim" }), h("div", { class: "inside" }, h("table", { class: "form-table" }, h("tbody", {},
          row("siteName", "Site adı"), row("phone", "Telefon", "text", "Görünen biçimiyle, ör. +90 (212) 000 00 00"), row("email", "İletişim e-postası", "email"), row("address", "Adres"),
          row("notifyEmail", "Form bildirim e-postası", "text", "Formlardan gelen mesajların gönderileceği adres(ler). Birden fazlaysa virgülle ayırın."))))),
        h("div", { class: "postbox" }, h("h2", { text: "Sosyal medya" }), h("div", { class: "inside" }, h("table", { class: "form-table" }, h("tbody", {}, Object.keys(s.socials).map(function (k) {
          soc[k] = h("input", { type: "url", value: s.socials[k] || "", placeholder: "https://", id: "soc_" + k });
          return h("tr", {}, h("th", {}, h("label", { for: "soc_" + k, text: k })), h("td", {}, soc[k]));
        }))), h("p", { class: "desc", text: "Boş bırakılan hesaplar sitede bağlantısız görünür." }))),
        h("p", {}, h("button", { class: "button button-primary", type: "submit", text: "Değişiklikleri kaydet" })));
      box.appendChild(form);
    }).catch(fail);
  };

  /* Kullanıcı deposu durumu (salt okunur) */
  var EVENT_NAMES = { login: "Giriş", logout: "Çıkış", login_failed: "Hatalı giriş denemesi" };
  function storageInfo() {
    var box = h("div", {});
    api("db.status").then(function (s) {
      if (s.storage !== "mysql") { box.appendChild(h("p", { class: "desc" }, h("span", { class: "badge", text: "Dosya" }), " Kullanıcılar sunucudaki bir dosyada tutuluyor.")); return; }
      box.appendChild(h("p", { class: "desc" }, h("span", { class: "badge ok", text: "MySQL" }), " Kullanıcılar veritabanında tutuluyor (" + s.users + " kayıt)."));
      if (s.events && s.events.length) box.appendChild(postbox("Son oturum hareketleri", h("ul", { class: "activity" }, s.events.map(function (e) {
        return h("li", {}, h("time", { text: fmtTime(e.t) }), h("span", {}, h("strong", { text: e.user || "bilinmeyen kullanıcı" }), " · " + (EVENT_NAMES[e.event] || e.event)));
      }))));
    }).catch(function () {});
    return box;
  }

  /* ================= Profil ================= */
  ROUTES.profile = function (c) {
    var u = state.user;
    c.appendChild(title("Profil"));
    var f = { name: h("input", { type: "text", value: u.name }), email: h("input", { type: "email", value: u.email }), password: h("input", { type: "password", autocomplete: "new-password" }), password2: h("input", { type: "password", autocomplete: "new-password" }), current: h("input", { type: "password", autocomplete: "current-password", required: true }) };
    c.appendChild(h("form", { onsubmit: function (e) {
      e.preventDefault();
      if (f.password.value !== f.password2.value) { notice("Yeni şifreler eşleşmiyor.", "error"); return; }
      api("profile.save", { name: f.name.value, email: f.email.value, password: f.password.value, current: f.current.value }).then(function (r) {
        state.user = r.user; $("#abUserName").textContent = r.user.name; f.current.value = f.password.value = f.password2.value = "";
        notice("Profil güncellendi.");
      }).catch(fail);
    } },
      h("div", { class: "postbox" }, h("h2", { text: "Hesap" }), h("div", { class: "inside" }, h("table", { class: "form-table" }, h("tbody", {},
        h("tr", {}, h("th", { text: "Kullanıcı adı" }), h("td", {}, h("code", { text: u.username }), h("p", { class: "desc", text: "Kullanıcı adı değiştirilemez." }))),
        h("tr", {}, h("th", { text: "Rol" }), h("td", { text: u.role === "admin" ? "Yönetici" : "Editör" })),
        h("tr", {}, h("th", {}, h("label", { text: "Ad" })), h("td", {}, f.name)),
        h("tr", {}, h("th", {}, h("label", { text: "E-posta" })), h("td", {}, f.email)))))),
      h("div", { class: "postbox" }, h("h2", { text: "Şifre" }), h("div", { class: "inside" }, h("table", { class: "form-table" }, h("tbody", {},
        h("tr", {}, h("th", { text: "Yeni şifre" }), h("td", {}, f.password, h("p", { class: "desc", text: "Değiştirmek istemiyorsanız boş bırakın. En az 10 karakter." }))),
        h("tr", {}, h("th", { text: "Yeni şifre (tekrar)" }), h("td", {}, f.password2)),
        h("tr", {}, h("th", { text: "Mevcut şifre *" }), h("td", {}, f.current, h("p", { class: "desc", text: "Değişiklikleri onaylamak için gerekli." }))))))),
      h("p", {}, h("button", { class: "button button-primary", type: "submit", text: "Profili güncelle" }))));
  };

  /* ================= Başlat ================= */
  fetch("api.php?a=me", { method: "POST", credentials: "same-origin" }).then(function (r) { return r.json(); }).then(function (r) {
    state.csrf = r.csrf;
    if (r.site) $("#abSite").textContent = r.site;
    if (r.user) enter(r);
    else showAuth(r.needsSetup ? "setup" : "login");
  }).catch(function () { showAuth("login", "Sunucuya bağlanılamadı. PHP desteği açık mı?"); });
})();
