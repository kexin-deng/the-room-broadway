import type { Metadata } from "next";
import Room from "./Room";

export const metadata: Metadata = {
  title: "The Room | Lyceum Theatre",
  description: "An interactive SVG occupancy archive for the Lyceum Theatre.",
};

export default function Home() {
  return <Room />;
}
