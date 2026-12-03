/* IW header v1 — canonical: https://theintelliwise.com/assets/header/
   Copy this file into each Intelliwise site. Handles the mobile Menu button
   and marks the current site in the nav. The header HTML itself is inlined
   in the page so the bar is in the first paint (no layout shift). */
(function () {
  var header = document.querySelector("header.iw-top");
  if (!header) return;
  var nav = header.querySelector("#iw-nav");
  var btn = header.querySelector(".iw-menu-btn");
  var site = header.getAttribute("data-iw-site") || "";
  var host = (location.hostname || "").replace(/^www\./, "");

  if (!site) {
    if (host.indexOf("blogs.") === 0) site = "blogs";
    else if (host.indexOf("ai-skills.") === 0) site = "skills";
    else if (host.indexOf("games.") === 0) site = "games";
    else if (host.indexOf("explorer.") === 0) site = "explorer";
    else if (host.indexOf("courses.") === 0) site = "courses";
    else site = "home";
  }

  var hostOf = {
    blogs: "blogs.theintelliwise.com",
    skills: "ai-skills.theintelliwise.com",
    games: "games.theintelliwise.com",
    explorer: "explorer.theintelliwise.com",
    courses: "courses.theintelliwise.com"
  };

  function mark() {
    if (!nav) return;
    [].forEach.call(nav.querySelectorAll("a"), function (a) {
      var on = false;
      if (site === "home") {
        on = a.getAttribute("href") === "https://theintelliwise.com/#about" && location.hash === "#about";
      } else if (hostOf[site]) {
        on = (a.hostname || "").replace(/^www\./, "") === hostOf[site];
      }
      a.classList.toggle("iw-on", on);
      if (on) a.setAttribute("aria-current", "page");
      else a.removeAttribute("aria-current");
    });
  }
  mark();
  window.addEventListener("hashchange", mark);

  if (btn && nav) {
    btn.addEventListener("click", function () {
      var open = nav.classList.toggle("iw-open");
      btn.setAttribute("aria-expanded", open ? "true" : "false");
    });
    nav.addEventListener("click", function (e) {
      if (e.target.closest && e.target.closest("a")) {
        nav.classList.remove("iw-open");
        btn.setAttribute("aria-expanded", "false");
      }
    });
  }
})();
