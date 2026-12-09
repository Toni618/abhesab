// دستیار هوش مصنوعی کشاورزی — فارسی، مبتنی بر داده واقعی
"use client";
import React, { useEffect, useRef, useState } from "react";
import { Card, Btn, Badge, Spinner, Err, Labeled, Select, inputCls, jsonFetch } from "@/components/ui";
import { useMyFields } from "@/components/fields";

type Msg = { role: "user" | "assistant"; content: string };

export default function AssistantPage() {
  const { farms } = useMyFields();
  const fields = (farms ?? []).flatMap((f) => f.fields);
  const [selectedFieldId, setSelectedFieldId] = useState("");
  const fieldId = selectedFieldId || fields[0]?.id || "";
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [ctxInfo, setCtxInfo] = useState<{ ndviPoints: number; weatherDays: number; dataSources: string[] } | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);


  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: "smooth" }); }, [msgs]);

  async function send() {
    const text = input.trim();
    if (!text || busy) return;
    setInput("");
    setMsgs((m) => [...m, { role: "user", content: text }]);
    setBusy(true); setErr(null);
    try {
      const j = await jsonFetch<{ sessionId: string; reply: string; context: { ndviPoints: number; weatherDays: number; dataSources: string[] } }>("/api/assistant", {
        method: "POST",
        body: JSON.stringify({ message: text, fieldId: fieldId || undefined, sessionId: sessionId ?? undefined }),
      });
      setSessionId(j.sessionId);
      setCtxInfo(j.context);
      setMsgs((m) => [...m, { role: "assistant", content: j.reply }]);
    } catch (e) {
      setErr((e as Error).message);
      setMsgs((m) => [...m, { role: "assistant", content: "متأسفانه پاسخ دریافت نشد. لطفاً دوباره تلاش کنید." }]);
    } finally { setBusy(false); }
  }

  return (
    <>
      <h1 className="font-bold text-xl text-[color:var(--accent2)]">دستیار هوشمند کشاورزی</h1>
      <div className="grid lg:grid-cols-[1fr_320px] gap-6 items-start">
        <Card className="min-h-[60vh] flex flex-col" title="گفت‌وگو با دستیار" subtitle="پاسخ‌ها فقط بر پایه داده واقعی همین سامانه ساخته می‌شوند">
          <div className="flex-1 overflow-auto space-y-3 mb-4 max-h-[52vh]">
            {msgs.length === 0 && (
              <div className="text-center py-10 text-sm text-[color:var(--text-dim)]">
                <div className="mx-auto mb-3 w-14 h-14 rounded-2xl grad-hero flex items-center justify-center text-white text-xl floaty">✦</div>
                سؤالتان را بپرسید — مثلاً: «وضعیت پوشش گیاهی قطعه را تحلیل کن» یا «این هفته نیاز آبی چقدر است؟»
              </div>
            )}
            {msgs.map((m, i) => (
              <div key={i} className={`flex ${m.role === "user" ? "justify-start" : "justify-end"}`}>
                <div className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm leading-loose whitespace-pre-wrap ${m.role === "user" ? "bg-[color:var(--accent2)] text-white rounded-bl-md" : "bg-white border border-[color:var(--card-border)] rounded-br-md"}`}>
                  {m.content}
                </div>
              </div>
            ))}
            {busy && <div className="text-xs text-[color:var(--text-dim)] flex items-center gap-2"><span className="w-4 h-4 border-2 border-emerald-300 border-t-[color:var(--accent)] rounded-full animate-spin" /> دستیار در حال بررسی داده‌های واقعی زمین…</div>}
            <div ref={bottomRef} />
          </div>
          {err && <Err msg={err} />}
          <div className="flex gap-2">
            <input className={inputCls} placeholder="پیام شما…" value={input} onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), send())} />
            <Btn onClick={send} disabled={busy || !input.trim()}>ارسال</Btn>
          </div>
        </Card>

        <div className="space-y-4">
          <Card title="زمین مورد بحث">
            <Labeled label="قطعه">
              <Select value={fieldId} onChange={setSelectedFieldId} options={[{ value: "", label: "بدون انتخاب" }, ...fields.map((f) => ({ value: f.id, label: `${f.cropType} · ${f.name}` }))]} />
            </Labeled>
            <p className="text-[11px] text-[color:var(--text-dim)] mt-2 leading-relaxed">با انتخاب قطعه، دستیار NDVI، هوا و ET واقعی آن را در بافت پاسخ قرار می‌دهد.</p>
          </Card>
          {ctxInfo && (
            <Card title="بافت داده واقعی استفاده‌شده">
              <div className="text-xs space-y-1.5 text-[color:var(--text-dim)]">
                <div>مشاهدات NDVI در بافت: <b className="text-[color:var(--accent)]">{ctxInfo.ndviPoints}</b></div>
                <div>روزهای هواشناسی: <b className="text-[color:var(--accent)]">{ctxInfo.weatherDays}</b></div>
                <div className="pt-1">{ctxInfo.dataSources.map((s) => <Badge key={s} tone="emerald">{s}</Badge>)}</div>
              </div>
            </Card>
          )}
          <Card title="اصول پاسخ دستیار">
            <ul className="text-xs space-y-2 text-[color:var(--text-dim)] leading-relaxed list-disc pr-4">
              <li>فقط از داده واقعی سامانه استفاده می‌کند؛ عدد بی‌داده نمی‌دهد.</li>
              <li>تاریخ و منبع داده را ذکر می‌کند.</li>
              <li>عدم قطعیت و «هشدار احتمالی» بودن تنش را صریح می‌گوید.</li>
              <li>برداشت آب چاه را فقط با داده اندازه‌گیری واقعی بیان می‌کند.</li>
            </ul>
          </Card>
        </div>
      </div>
    </>
  );
}
