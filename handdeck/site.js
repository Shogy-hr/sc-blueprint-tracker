/* HandDeck pages: the newest version from version.json (the same file HandDeck's own update check reads),
   the headset picker on Setup, links to the old one-page site, and the banner film on Overview. */
(function () {
  var body = document.body, root = body.getAttribute("data-root") || "";
  function each(sel, fn) { var l = document.querySelectorAll(sel); for (var i = 0; i < l.length; i++) fn(l[i]); }
  var ours = /^https:\/\/github\.com\/Shogy-hr\/HandDeck\//;

  // 1) download links, version, size, checksum: always the newest release
  try {
    fetch(root + "version.json?t=" + Date.now(), { cache: "no-store" })
      .then(function (r) { return r.json(); })
      .then(function (d) {
        var s = d && d.stable;
        if (!s || !s.version || !/^[0-9.]+$/.test(s.version)) return;
        var mb = s.size ? Math.round(s.size / 1048576) + " MB" : "";
        if (s.url && ours.test(s.url)) each("[data-dl]", function (a) { a.href = s.url; });
        each("[data-ver]", function (e) { e.textContent = s.version; });
        if (mb) each("[data-size]", function (e) { e.textContent = mb; });
        if (s.notes && ours.test(s.notes)) each("[data-notes]", function (a) { a.href = s.notes; });
        each("[data-exe]", function (e) { e.textContent = "HandDeck-Setup-" + s.version + ".exe"; });
        if (s.sha256 && /^[0-9a-f]{64}$/.test(s.sha256)) each("[data-sha]", function (e) { e.textContent = s.sha256; });
        // "New in x.y.z" is written for one version: for a newer one, the release notes link instead
        each("[data-new-for]", function (e) {
          var same = e.getAttribute("data-new-for") === s.version;
          e.hidden = !same;
          var alt = e.nextElementSibling;
          if (alt && alt.hasAttribute("data-new-else")) alt.hidden = same;
        });
      })
      .catch(function () {});
  } catch (e) {}

  // 2) headset picker (Setup): #frame, #quest or #steamvr; the last choice is remembered on this browser
  var pk = document.querySelector(".picker");
  if (pk) {
    var tabs = [].slice.call(pk.querySelectorAll("[role=tab]"));
    var ids = tabs.map(function (b) { return b.getAttribute("aria-controls"); });
    var sel = function (id, keep) {
      tabs.forEach(function (b) {
        var on = b.getAttribute("aria-controls") === id;
        b.setAttribute("aria-selected", on ? "true" : "false");
        b.tabIndex = on ? 0 : -1;
        var p = document.getElementById(b.getAttribute("aria-controls"));
        if (p) p.classList.toggle("on", on);
      });
      try { localStorage.setItem("hd-headset", id); } catch (e) {}
      if (keep && history.replaceState) history.replaceState(null, "", "#" + id);
    };
    tabs.forEach(function (b, i) {
      b.addEventListener("click", function () { sel(ids[i], true); });
      b.addEventListener("keydown", function (e) {
        var j = e.key === "ArrowRight" ? (i + 1) % tabs.length : e.key === "ArrowLeft" ? (i - 1 + tabs.length) % tabs.length : -1;
        if (j < 0) return;
        e.preventDefault();
        tabs[j].focus();
        sel(ids[j], true);
      });
    });
    var stored = null;
    try { stored = localStorage.getItem("hd-headset"); } catch (e) {}
    var h = location.hash.slice(1);
    sel(ids.indexOf(h) >= 0 ? h : ids.indexOf(stored) >= 0 ? stored : ids[0], false);
    window.addEventListener("hashchange", function () {
      var h2 = location.hash.slice(1);
      if (ids.indexOf(h2) >= 0) sel(h2, false);
    });
  }

  // 3) links to the old one-page site still land in the right place
  if (body.getAttribute("data-page") === "overview") {
    var old = { "#gestures": "features/#gestures", "#hd-setup": "#download", "#hd-setup-info": "#download", "#hd-sha": "setup/#checksum" };
    var move = function () { var to = old[location.hash]; if (to) location.replace(to); };
    move();
    window.addEventListener("hashchange", move);
  }

  // 4) the banner film: plays, rests on its last picture, plays again; still while out of sight
  var v = document.querySelector(".banner video");
  if (v) {
    v.muted = true;
    var still = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!still) {
      var seen = true, timer = null;
      var go = function () {
        if (document.hidden || !seen) return;
        var p = v.play();
        if (p && p.catch) p.catch(function () {});
      };
      v.addEventListener("ended", function () {
        clearTimeout(timer);
        timer = setTimeout(function () { try { v.currentTime = 0; } catch (e) {} go(); }, 6000);
      });
      if ("IntersectionObserver" in window) {
        new IntersectionObserver(function (es) {
          seen = es[0].isIntersecting;
          if (seen && (v.paused && !v.ended)) go();
          else if (!seen) v.pause();
        }).observe(v);
      }
      document.addEventListener("visibilitychange", function () { if (!document.hidden && v.paused && !v.ended) go(); });
      go();
    }
  }
})();
