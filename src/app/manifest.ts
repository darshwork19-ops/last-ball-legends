import type { MetadataRoute } from "next";

// Lets phones "Add to Home Screen" and launch the game full screen in landscape.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Last Ball Legends",
    short_name: "Last Ball",
    description: "Broadcast-style cricket: time it, read it, win it off the last ball.",
    start_url: "/",
    display: "fullscreen",
    orientation: "landscape",
    background_color: "#05080f",
    theme_color: "#0b1220",
    icons: [{ src: "/favicon.ico", sizes: "any", type: "image/x-icon" }],
  };
}
