/** The system the window runs on, as the texts call it. */
export const PLATFORM = navigator.userAgent.includes("Windows")
  ? "Windows"
  : navigator.userAgent.includes("Linux")
    ? "Linux"
    : "Mac";
