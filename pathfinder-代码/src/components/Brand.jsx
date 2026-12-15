import React from "react";

export default function Brand() {
  return (
    <span className="inline-flex items-center gap-2.5 text-xl font-extrabold tracking-tight text-[#123e32]">
      <img src={import.meta.env.BASE_URL + "favicon.svg"} width="36" height="36" alt="" />
      Pathfinder
    </span>
  );
}
