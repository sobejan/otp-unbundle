// MD3 pressed ripple for every .state-layer element, from one document listener. It only sets
// two custom properties through CSSOM (allowed under the page's CSP) and toggles a class; the
// animation itself is CSS and is skipped under prefers-reduced-motion.
let isInstalled = false;

export function installRipple() {
  if (isInstalled) return;
  isInstalled = true;
  document.addEventListener(
    "pointerdown",
    (event) => {
      const el = event.target instanceof Element ? event.target.closest(".state-layer") : null;
      if (!el || el.matches(":disabled, [aria-disabled='true']")) return;
      const rect = el.getBoundingClientRect();
      const size = Math.hypot(rect.width, rect.height) * 2;
      el.style.setProperty("--ripple-x", `${event.clientX - rect.left - size / 2}px`);
      el.style.setProperty("--ripple-y", `${event.clientY - rect.top - size / 2}px`);
      el.style.setProperty("--ripple-size", `${size}px`);
      el.classList.remove("is-rippling");
      void el.offsetWidth; // restart the animation on quick repeated presses
      el.classList.add("is-rippling");
    },
    { passive: true }
  );
  document.addEventListener("animationend", (event) => {
    if (event.animationName === "md-ripple") event.target.classList?.remove("is-rippling");
  });
}
