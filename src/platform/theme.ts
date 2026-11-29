/** True for a color darker than mid gray; Azure DevOps sets its theme only as CSS variables, so the background decides. */
export function isDarkColor(value: string): boolean {
  const text = value.trim();
  let channels: number[] | undefined;
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(text);
  if (hex) {
    const digits = hex[1].length === 3 ? hex[1].split("").map((digit) => digit + digit) : hex[1].match(/../g) || [];
    channels = digits.map((pair) => parseInt(pair, 16));
  } else {
    const rgb = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(text);
    if (rgb) channels = [rgb[1], rgb[2], rgb[3]].map(Number);
  }
  if (!channels || channels.some((channel) => !Number.isFinite(channel))) return false;
  const [red, green, blue] = channels.map((channel) => {
    const value = channel / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue < 0.18;
}

/** Adds the theme-dark class while Azure DevOps shows a dark theme, including after people switch themes. */
export function watchTheme(): void {
  const update = () => {
    const background = getComputedStyle(document.documentElement).getPropertyValue("--background-color");
    document.documentElement.classList.toggle("theme-dark", isDarkColor(background));
  };
  update();
  window.addEventListener("themeApplied", update);
}
