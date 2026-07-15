import type { Metadata } from "next";
import Room from "./Room";

export const metadata: Metadata = {
  title: "The Room | Broadway Theatre Archive",
  description: "An interactive archive of Broadway theatre rooms, name changes, seat geometry, and weekly occupancy.",
};

export default function Home() {
  return <Room />;
}
