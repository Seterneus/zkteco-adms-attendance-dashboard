import Image from "next/image";

export function BrandMark({ size = 36 }: { size?: number }) {
  return <span className="zigtech-mark" aria-hidden="true"><Image src="/zigtech-mark.svg" alt="" width={size} height={size} /></span>;
}
