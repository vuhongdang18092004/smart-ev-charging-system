"use client";
import { useEffect, useState } from "react";
import { getMyOperator } from "@/services/operator-service";
import type { Operator } from "@/types/management";
import { OperatorLogoForm } from "./operator-logo-form";

export function OperatorProfilePage() {
  const [operator, setOperator] = useState<Operator>();
  const [failed, setFailed] = useState(false);
  useEffect(() => { void getMyOperator().then(setOperator).catch(() => setFailed(true)); }, []);
  return <section className="grid gap-4 rounded-2xl border border-line bg-surface p-5">
    <h1 className="text-xl font-semibold">Hồ sơ đơn vị vận hành</h1>
    {failed ? <p role="alert">Không thể tải hồ sơ.</p> : operator
      ? <><p>{operator.name} · {operator.email}</p><OperatorLogoForm operator={operator} /></>
      : <p>Đang tải…</p>}
  </section>;
}
