/*
 * CronTicket Embed. Put this where the tickets should appear on your page:
 *
 *   <div data-cronticket-event="your-event-slug" data-theme="light"></div>
 *   <script src="https://<cronticket>/embed.js" async></script>
 *
 * data-theme is "light", "dark", or left out to follow the visitor's device.
 * Plain ES5 with no dependencies, so it runs on any site. Payment opens in a new tab on Paystack:
 * nothing about the buyer or the payment passes through your page.
 */
(function () {
  "use strict";
  var script = document.currentScript;
  if (!script || window.__cronticketEmbed) return;
  window.__cronticketEmbed = true;

  var origin = new URL(script.src).origin;
  var frames = [];

  function mount(container) {
    var slug = container.getAttribute("data-cronticket-event");
    if (!slug || container.querySelector("iframe")) return;
    var theme = container.getAttribute("data-theme");
    var src = origin + "/embed/" + encodeURIComponent(slug);
    if (theme === "light" || theme === "dark") src += "?theme=" + theme;

    var frame = document.createElement("iframe");
    frame.src = src;
    frame.title = "Buy tickets on CronTicket";
    frame.loading = "lazy";
    // Starting height until the page inside reports its own.
    frame.style.cssText = "display:block;width:100%;max-width:560px;height:560px;border:0;margin:0 auto";
    container.appendChild(frame);
    frames.push(frame);
  }

  // The page inside the frame reports its height as it changes, so there's never an inner scrollbar.
  window.addEventListener("message", function (event) {
    var data = event.data;
    if (event.origin !== origin || !data || data.type !== "cronticket:resize" || typeof data.height !== "number") return;
    for (var i = 0; i < frames.length; i++) {
      if (frames[i].contentWindow === event.source) {
        frames[i].style.height = Math.min(Math.max(Math.round(data.height), 120), 5000) + "px";
      }
    }
  });

  var containers = document.querySelectorAll("[data-cronticket-event]");
  for (var i = 0; i < containers.length; i++) mount(containers[i]);
})();
