import { Verification, money } from "@/lib/verification";

export default function TransactionDetails({ data }: { data: Verification }) {
  return (
    <section className="panel-pad space-y-3">
      <h2>Thông tin chuyển khoản</h2>
      <p className="break-words text-2xl font-semibold text-white">
        {money(data.amount_vnd)}
      </p>
      <dl className="space-y-3">
        <div>
          <dt className="text-sm text-slate-500">Người nhận</dt>
          <dd className="break-words font-medium text-white">
            {data.recipient_label}
          </dd>
        </div>
        <div>
          <dt className="text-sm text-slate-500">Mục đích</dt>
          <dd className="break-words text-slate-200">{data.purpose}</dd>
        </div>
      </dl>
      <p className="text-sm text-slate-500">{data.identity_note}</p>
    </section>
  );
}
