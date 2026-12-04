(() => {
  const storageKey = "gordonCS-theme";
  const root = document.documentElement;

  try {
    root.dataset.theme = localStorage.getItem(storageKey) === "dark" ? "dark" : "light";
  } catch (error) {
    console.error("Could not read the saved theme preference.", error);
    root.dataset.theme = "light";
  }

  document.addEventListener("DOMContentLoaded", () => {
    const toggle = document.getElementById("theme-toggle");
    const icon = document.getElementById("theme-icon");
    if (!toggle || !icon) {
      console.error("The page is missing the theme toggle button or icon.");
      return;
    }

    const updateToggle = () => {
      const darkMode = root.dataset.theme === "dark";
      toggle.setAttribute("aria-pressed", String(darkMode));
      toggle.setAttribute("aria-label", `Switch to ${darkMode ? "light" : "dark"} mode`);
      icon.textContent = darkMode ? "light_mode" : "dark_mode";
    };

    toggle.addEventListener("click", () => {
      const nextTheme = root.dataset.theme === "dark" ? "light" : "dark";
      root.dataset.theme = nextTheme;
      try {
        localStorage.setItem(storageKey, nextTheme);
      } catch (error) {
        console.error("Could not save the theme preference for other pages.", error);
      }
      updateToggle();
    });

    updateToggle();
  });
})();
