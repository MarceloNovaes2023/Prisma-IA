import Link from "next/link";
import {
  ChevronRight,
  ExternalLink,
  MessageSquare,
  Search,
  Send,
  SkipForward,
  Sparkles,
  Tag,
  UserRound,
} from "lucide-react";
import { AiModeSelect } from "@/components/inbox/ai-mode-select";
import { Composer } from "@/components/inbox/composer";
import { StageSelect } from "@/components/inbox/stage-select";
import { ScrollToBottom } from "@/components/scroll-to-bottom";
import { Avatar, Badge, Card, Score } from "@/components/ui";
import { skipFollowupAction, sendFollowupAction, qualifyAction } from "@/lib/actions";
import { brl, clockTime, dayLabel, formatPhone, relativeTime } from "@/lib/format";
import {
  getFollowups,
  getLead,
  getMessages,
  getOrders,
  listConversations,
} from "@/lib/queries";
import { VERTICALS, renderTemplate, scoreBand, verticalBySlug } from "@/lib/verticals";
import { parseStamp } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function InboxPage({
  searchParams,
}: {
  searchParams: Promise<{ lead?: string; q?: string; vertical?: string }>;
}) {
  const params = await searchParams;
  const query = (params.q ?? "").toLowerCase().trim();
  const verticalFilter = params.vertical ?? "";

  const conversations = (await listConversations()).filter((conversation) => {
    if (verticalFilter && conversation.lead.vertical !== verticalFilter) return false;
    if (!query) return true;
    return (
      conversation.lead.name.toLowerCase().includes(query) ||
      conversation.lead.phone.includes(query) ||
      conversation.lastMessage.toLowerCase().includes(query)
    );
  });

  const selectedId = Number(params.lead) || conversations[0]?.lead.id;
  const lead = selectedId ? await getLead(selectedId) : undefined;
  const messages = lead ? await getMessages(lead.id) : [];
  const followups = lead ? await getFollowups(lead.id) : [];
  const orders = lead ? await getOrders(lead.id) : [];
  const vertical = lead ? verticalBySlug(lead.vertical) : undefined;
  const answers = lead ? (JSON.parse(lead.answers || "{}") as Record<string, string>) : {};
  const band = lead ? scoreBand(lead.score) : undefined;

  const suggestions =
    vertical && lead
      ? vertical.cadence.map((step) => ({
          label: step.label,
          text: renderTemplate(step.template, {
            primeiro_nome: lead.name.split(" ")[0],
            nome: lead.name,
            vendedor: lead.owner.split(" ")[0],
            empresa: "PRISMA IA",
            bairro: lead.city ?? "seu bairro",
            peca: "nossa peça",
            procedimento: answers[vertical.qualification[0].key] ?? "o procedimento",
            veiculo: "o veículo",
          }),
        }))
      : [];

  return (
    <div className="mx-auto flex max-w-[1500px] flex-col gap-4 lg:h-[calc(100vh-48px)]">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[19px] font-semibold tracking-tight">Conversas</h1>
          <p className="text-[12px] text-muted">
            {conversations.length} conversas · resposta média de {conversations.length ? "3" : "0"} min
          </p>
        </div>
        <div className="flex items-center gap-2">
          <form action="/inbox" className="relative">
            <Search size={13} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-dim" />
            <input
              name="q"
              defaultValue={params.q ?? ""}
              placeholder="Buscar lead ou mensagem"
              className="input h-8 w-[230px] pl-8 text-[12px]"
            />
            {verticalFilter && <input type="hidden" name="vertical" value={verticalFilter} />}
          </form>
          <form action="/inbox" className="flex items-center gap-1">
            <select name="vertical" defaultValue={verticalFilter} className="select h-8 w-auto py-0 text-[11.5px]">
              <option value="">Todos os nichos</option>
              {VERTICALS.map((item) => (
                <option key={item.slug} value={item.slug}>
                  {item.short}
                </option>
              ))}
            </select>
            {params.q && <input type="hidden" name="q" value={params.q} />}
            <button className="btn h-8 px-2.5" type="submit">
              <ChevronRight size={13} />
            </button>
          </form>
          <Link href="/leads/novo" className="btn btn-primary h-8">
            <MessageSquare size={13} /> Nova conversa
          </Link>
        </div>
      </div>

      <div className="grid gap-3 lg:min-h-0 lg:flex-1 lg:grid-cols-[286px_minmax(0,1fr)_306px]">
        {/* lista */}
        <Card padded={false} className="flex max-h-[300px] min-h-0 flex-col overflow-hidden lg:max-h-none">
          <div className="flex items-center justify-between border-b border-line px-3 py-2 text-[10.5px] uppercase tracking-wider text-dim">
            <span>Fila de atendimento</span>
            <span>{conversations.length}</span>
          </div>
          <div className="scroll-area min-h-0 flex-1">
            {conversations.map((conversation) => {
              const item = conversation.lead;
              const active = item.id === selectedId;
              const itemVertical = verticalBySlug(item.vertical);
              return (
                <Link
                  key={item.id}
                  href={`/inbox?lead=${item.id}${params.q ? `&q=${params.q}` : ""}${verticalFilter ? `&vertical=${verticalFilter}` : ""}`}
                  className={`flex items-start gap-2.5 border-b border-line-soft px-3 py-2.5 transition-colors ${active ? "bg-[#151f29]" : "hover:bg-[#101923]"}`}
                >
                  <Avatar name={item.name} size={30} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-[12.5px] font-medium">{item.name}</span>
                      {conversation.unread > 0 && <span className="size-1.5 shrink-0 rounded-full bg-lime" />}
                      <span className="ml-auto shrink-0 text-[10px] text-dim">
                        {relativeTime(conversation.lastAt)}
                      </span>
                    </div>
                    <p className="mt-0.5 line-clamp-1 text-[11px] text-dim">{conversation.lastMessage}</p>
                    <div className="mt-1 flex items-center gap-1.5">
                      <span
                        className="size-1.5 rounded-full"
                        style={{ background: itemVertical?.color }}
                        title={itemVertical?.name}
                      />
                      <span className="text-[10px] text-dim">{itemVertical?.short}</span>
                      <span className="ml-auto">
                        <Score value={item.score} />
                      </span>
                    </div>
                  </div>
                </Link>
              );
            })}
            {conversations.length === 0 && (
              <p className="px-3 py-8 text-center text-[12px] text-dim">Nenhuma conversa encontrada.</p>
            )}
          </div>
        </Card>

        {/* thread */}
        {lead ? (
          <Card padded={false} className="flex min-h-[75vh] flex-col overflow-hidden lg:min-h-0">
            <div className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2.5">
              <Avatar name={lead.name} size={32} />
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <p className="truncate text-[13px] font-medium">{lead.name}</p>
                  {band && (
                    <>
                      <Badge tone={band.tone}>{band.label}</Badge>
                      {band.action && (
                        <div className="ml-2 text-[10px] text-dim whitespace-break-all" title={band.action}>
                          {band.action.substring(0, 50)}{band.action.length > 50 ? "..." : ""}
                        </div>
                      )}
                      {band.followupDays !== undefined && (
                        <div className="ml-2 text-[10px] text-dim">FN {band.followupDays}d</div>
                      )}
                    </>
                  )}
                </div>
                <p className="text-[10.5px] text-dim">
                  {formatPhone(lead.phone)} · {vertical?.short} · {lead.source}
                </p>
              </div>
              <div className="ml-auto flex items-center gap-1.5">
                <AiModeSelect leadId={lead.id} mode={lead.ai_mode ?? "copilot"} />
                <StageSelect
                  leadId={lead.id}
                  stage={lead.stage}
                  options={vertical?.stages.map((stage) => ({ key: stage.key, label: stage.label })) ?? []}
                />
              </div>
            </div>

            <ScrollToBottom className="scroll-area min-h-0 flex-1 space-y-1 bg-[#0a1016] px-3 py-3">
              {messages.map((message, index) => {
                const previous = messages[index - 1];
                const showDay =
                  !previous ||
                  parseStamp(previous.created_at).toDateString() !== parseStamp(message.created_at).toDateString();
                return (
                  <div key={message.id}>
                    {showDay && (
                      <div className="my-2 flex justify-center">
                        <span className="rounded-full bg-[#141d26] px-2 py-0.5 text-[10px] text-dim">
                          {dayLabel(message.created_at)}
                        </span>
                      </div>
                    )}
                    <div className={`flex ${message.direction === "out" ? "justify-end" : "justify-start"}`}>
                      <div
                        className={`max-w-[78%] rounded-xl px-2.5 py-1.5 text-[12px] leading-relaxed ${message.direction === "out" ? "rounded-br-sm bg-[#1d3520] text-[#e8ffd8]" : "rounded-bl-sm bg-[#141d26] text-fg"}`}
                      >
                        <p className="whitespace-pre-wrap">{message.body}</p>
                        <div className="mt-0.5 flex items-center justify-end gap-1 text-[9.5px] text-white/35">
                          {message.author === "ai" && (
                            <span className="inline-flex items-center gap-0.5 text-lime/70">
                              <Sparkles size={8} /> IA
                            </span>
                          )}
                          {message.template_key && message.author !== "ai" && (
                            <span className="inline-flex items-center gap-0.5">
                              <Sparkles size={8} /> {message.template_key}
                            </span>
                          )}
                          <span>{clockTime(message.created_at)}</span>
                          {message.direction === "out" && (
                            <span className={message.status === "failed" ? "text-rose" : "text-lime/60"}>
                              {message.status === "failed" ? "falhou" : "✓✓"}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
              {messages.length === 0 && (
                <p className="py-10 text-center text-[12px] text-dim">Nenhuma mensagem ainda.</p>
              )}
            </ScrollToBottom>

            <Composer leadId={lead.id} suggestions={suggestions} aiMode={lead.ai_mode ?? "copilot"} />
          </Card>
        ) : (
          <Card className="grid place-items-center text-[12.5px] text-dim">Selecione uma conversa</Card>
        )}

        {/* painel do lead */}
        <div className="scroll-area min-h-0 space-y-3 overflow-y-auto pr-0.5">
          {lead && vertical && (
            <>
              <Card>
                <div className="flex items-center justify-between">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-dim">Qualificação</p>
                  <Badge tone={band?.tone ?? "neutral"}>score {lead.score}</Badge>
                </div>
                <form action={qualifyAction} className="mt-2.5 space-y-2.5">
                  <input type="hidden" name="leadId" value={lead.id} />
                  {vertical.qualification.map((question) => (
                    <div key={question.key}>
                      <label className="label mb-1">{question.label}</label>
                      <select name={`q_${question.key}`} defaultValue={answers[question.key] ?? ""} className="select">
                        <option value="">Não perguntado</option>
                        {question.options.map((option) => (
                          <option key={option.label} value={option.label}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  ))}
                  <button className="btn w-full" type="submit">
                    Recalcular score
                  </button>
                </form>
              </Card>

              <Card>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-dim">Ficha do lead</p>
                <dl className="mt-2 space-y-1.5 text-[11.5px]">
                  <div className="flex justify-between gap-2">
                    <dt className="text-dim">Valor potencial</dt>
                    <dd className="tabular-nums">{brl(lead.value)}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-dim">Responsável</dt>
                    <dd>{lead.owner}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-dim">Origem</dt>
                    <dd className="truncate text-right">{lead.source}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-dim">Cidade</dt>
                    <dd>{lead.city ?? "—"}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-dim">Entrou em</dt>
                    <dd>{dayLabel(lead.created_at)}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-dim">Último contato</dt>
                    <dd>{relativeTime(lead.last_inbound_at ?? lead.last_outbound_at)}</dd>
                  </div>
                </dl>
                <div className="mt-2.5 flex flex-wrap gap-1">
                  <span className="chip">
                    <Tag size={10} /> {vertical.short}
                  </span>
                  <span className="chip">
                    <UserRound size={10} /> opt-in
                  </span>
                </div>
              </Card>

              <Card padded={false}>
                <div className="flex items-center justify-between px-4 py-2.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-dim">Cadência</p>
                  <span className="text-[10.5px] text-dim">{followups.filter((f) => f.status === "pending").length} pendentes</span>
                </div>
                <div className="border-t border-line-soft">
                  {followups.slice(0, 4).map((followup) => {
                    const step = vertical.cadence[followup.step];
                    return (
                      <div key={followup.id} className="border-b border-line-soft px-4 py-2 last:border-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-[11.5px] font-medium">
                            {step?.label ?? `Etapa ${followup.step + 1}`}
                          </span>
                          <Badge tone={followup.status === "pending" ? "amber" : "neutral"}>
                            {followup.status === "pending" ? `D+${step?.day ?? "?"}` : followup.status}
                          </Badge>
                        </div>
                        <p className="mt-1 line-clamp-2 text-[10.5px] text-dim">{followup.template}</p>
                        {followup.status === "pending" && (
                          <div className="mt-1.5 flex gap-1.5">
                            <form action={sendFollowupAction}>
                              <input type="hidden" name="followupId" value={followup.id} />
                              <button className="btn h-6 px-2 text-[10.5px]" type="submit">
                                <Send size={10} /> Enviar
                              </button>
                            </form>
                            <form action={skipFollowupAction}>
                              <input type="hidden" name="followupId" value={followup.id} />
                              <button className="btn btn-ghost h-6 px-2 text-[10.5px]" type="submit">
                                <SkipForward size={10} /> Pular
                              </button>
                            </form>
                          </div>
                        )}
                      </div>
                    );
                  })}
                  {followups.length === 0 && (
                    <p className="px-4 py-4 text-center text-[11px] text-dim">Nenhum follow-up agendado.</p>
                  )}
                </div>
              </Card>

              {orders.length > 0 && (
                <Card padded={false}>
                  <div className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-dim">
                    Pedidos
                  </div>
                  <div className="border-t border-line-soft">
                    {orders.map((order) => (
                      <Link
                        key={order.id}
                        href="/operacoes"
                        className="flex items-center justify-between border-b border-line-soft px-4 py-2 text-[11.5px] last:border-0 hover:bg-[#101923]"
                      >
                        <div>
                          <p className="font-medium">{order.code}</p>
                          <p className="text-[10px] text-dim">{brl(order.total)}</p>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <Badge tone={order.status === "entregue" ? "lime" : order.status === "enviado" ? "cyan" : "amber"}>
                            {order.status}
                          </Badge>
                          <ExternalLink size={11} className="text-dim" />
                        </div>
                      </Link>
                    ))}
                  </div>
                </Card>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}