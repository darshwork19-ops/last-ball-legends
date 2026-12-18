import type { MetadataRoute } from "next";

// Lets phones "Add to Home Screen" and launch the game full screen in landscape.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Find the Fixer",
    short_name: "Find the Fixer",
    description: "A cricket mystery: someone fixed the final. Bat, spot the signals, name the fixer.",
    start_url: "/",
    display: "fullscreen",
    orientation: "landscape",
    background_color: "#05080f",
    theme_color: "#0b1220",
    icons: [{ src: "/favicon.ico", sizes: "any", type: "image/x-icon" }],
  };
}
