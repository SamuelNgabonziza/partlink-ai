"use client";

import { useEffect, useState } from "react";

export function HomeGreeting({ name }: { name: string }) {
  const [greeting, setGreeting] = useState("Welcome");
  useEffect(() => {
    function sync() {
      const hour = new Date().getHours();
      setGreeting(hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening");
    }
    const frame = requestAnimationFrame(sync);
    const timer = setInterval(sync, 60_000);
    return () => { cancelAnimationFrame(frame); clearInterval(timer); };
  }, []);
  return <h1>{greeting}, {name}</h1>;
}
