export function isPortraitViewport(): boolean {
  return window.innerHeight > window.innerWidth;
}

export function isPausedForEnvironment(): boolean {
  return document.hidden || isPortraitViewport();
}
