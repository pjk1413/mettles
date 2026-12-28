import { Problem } from "../problem";

export const metadata = { robots: { index: false, follow: false } };

export default function Unavailable() {
  return <Problem />;
}
