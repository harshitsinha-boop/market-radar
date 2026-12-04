import Link from "next/link";
import { BUCKET_LABEL } from "@/lib/format";

export function PayBadge({ basis, meets }: { basis: string | null; meets: boolean | null }) {
  if (basis === "none" || !basis) return <span className="badge text-bg-light border">pay n/a</span>;
  const est = basis === "estimated";
  return (
    <span className={`badge ${meets ? (est ? "text-bg-info" : "text-bg-success") : "text-bg-light border"}`} title={est ? "Estimated from market × seniority × stage — not posted" : "Posted by the employer"}>
      {est ? "est. " : "posted "}{meets ? "≥ bar" : "< bar"}
    </span>
  );
}

export const BucketBadge = ({ bucket }: { bucket: string | null }) =>
  bucket ? <span className={`badge ${bucket.startsWith("P0") ? "text-bg-primary" : "text-bg-secondary"}`}>{BUCKET_LABEL[bucket] ?? bucket}</span> : null;

export const MarketBadge = ({ market }: { market: string | null }) => (market ? <span className="badge text-bg-light border">{market}</span> : null);

export function ScoreCell({ score, breakdown }: { score: number; breakdown: Record<string, { points: number; max: number; why: string }> }) {
  const tone = score >= 70 ? "success" : score >= 45 ? "warning" : "secondary";
  return (
    <details>
      <summary style={{ cursor: "pointer", listStyle: "none" }}>
        <span className={`badge text-bg-${tone} score-pill`}>{score}</span>
      </summary>
      <table className="table table-sm mt-2 mb-0 small" style={{ minWidth: 260 }}>
        <tbody>
          {Object.entries(breakdown).map(([k, v]) => (
            <tr key={k}>
              <td className="text-body-secondary">{k.replace(/_/g, " ")}</td>
              <td className="text-end fw-semibold">{v.points}/{v.max}</td>
              <td className="text-body-secondary">{v.why}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}

export const CompanyLink = ({ slug, name }: { slug: string | null; name: string }) =>
  slug ? <Link href={`/company/${slug}`}>{name}</Link> : <>{name}</>;

export function Select({ name, value, options, label }: { name: string; value?: string; options: [string, string][]; label: string }) {
  return (
    <select name={name} defaultValue={value ?? ""} className="form-select form-select-sm" aria-label={label} style={{ width: "auto" }}>
      <option value="">{label}</option>
      {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
    </select>
  );
}
