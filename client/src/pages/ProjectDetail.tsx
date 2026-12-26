import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useAuth } from "@/_core/hooks/useAuth";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import ContactCombobox, { contactFullName, type ContactOption } from "@/components/ContactCombobox";
import { trpc } from "@/lib/trpc";
import { ArrowLeft, Edit, CheckCircle2, Clock, Wrench, Package, Play, Zap, Plus, DollarSign, Trash2, FileText, Tag, Building2, Check, X } from "lucide-react";
import { formatPHP } from "@/lib/utils";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useState, useEffect, useMemo } from "react";
import { toast } from "sonner";
import { useLocation, useParams } from "wouter";

const STAGES = [
  { value: "procurement", label: "Procurement", icon: Package, color: "text-yellow-400", bgColor: "bg-yellow-500" },
  { value: "implementation", label: "Implementation", icon: Wrench, color: "text-blue-400", bgColor: "bg-blue-500" },
  { value: "ongoing", label: "On-going", icon: Play, color: "text-purple-400", bgColor: "bg-purple-500" },
  { value: "completed", label: "Project Completed", icon: CheckCircle2, color: "text-green-400", bgColor: "bg-green-500" },
];

function ProgressStepper({ currentStage }: { currentStage: string }) {
  const currentIndex = STAGES.findIndex((s) => s.value === currentStage);

  return (
    <div className="w-full py-6">
      <div className="flex items-center justify-between relative">
        {/* Background line */}
        <div className="absolute top-6 left-0 right-0 h-1 bg-border/50 mx-12" />
        {/* Progress line */}
        <div
          className="absolute top-6 left-0 h-1 bg-primary mx-12 transition-all duration-500"
          style={{ width: `${(currentIndex / (STAGES.length - 1)) * (100 - 12)}%` }}
        />

        {STAGES.map((stage, idx) => {
          const Icon = stage.icon;
          const isCompleted = idx < currentIndex;
          const isCurrent = idx === currentIndex;
          const isFuture = idx > currentIndex;

          return (
            <div key={stage.value} className="flex flex-col items-center z-10 relative">
              <div
                className={`w-12 h-12 rounded-full flex items-center justify-center border-2 transition-all duration-300 ${
                  isCompleted
                    ? "bg-primary border-primary"
                    : isCurrent
                    ? `${stage.bgColor} border-primary ring-4 ring-primary/20`
                    : "bg-muted/30 border-border"
                }`}
              >
                {isCompleted ? (
                  <CheckCircle2 className="h-6 w-6 text-primary-foreground" />
                ) : (
                  <Icon className={`h-5 w-5 ${isCurrent ? "text-white" : "text-muted-foreground"}`} />
                )}
              </div>
              <span className={`mt-3 text-sm font-medium ${isCurrent ? stage.color : isFuture ? "text-muted-foreground" : "text-foreground"}`}>
                {stage.label}
              </span>
              {isCurrent && (
                <span className="mt-1 text-xs text-primary font-semibold">Current</span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default function ProjectDetail() {
  const params = useParams<{ id: string }>();
  const projectId = parseInt(params.id || "0");
  const [, navigate] = useLocation();
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [isStageDialogOpen, setIsStageDialogOpen] = useState(false);
  const [stageNotes, setStageNotes] = useState("");
  const [newStage, setNewStage] = useState("");
  const [editContact, setEditContact] = useState<ContactOption | null>(null);
  const [editAddress, setEditAddress] = useState("");
  const utils = trpc.useUtils();

  const { data: project, isLoading } = trpc.projects.getById.useQuery({ id: projectId });
  // Same query key as ContactCombobox uses, so tRPC serves it from cache.
  const { data: contactsData } = trpc.contacts.list.useQuery({ search: "", page: 1, limit: 500 });
  const contactOptions = (contactsData?.items ?? []) as unknown as ContactOption[];
  const { data: history } = trpc.projects.getHistory.useQuery({ projectId });
  const { data: setupTypes } = trpc.config.getOptions.useQuery({ category: "project_setup_type" });
  const { data: opportunitiesList } = trpc.opportunities.list.useQuery({ search: undefined, status: undefined });
  const { data: quotationsList } = trpc.quotations.list.useQuery();
  // Change #1 — "Project Use" stock-outs tagged to this project (read-only; no totals).
  const { data: projectUseReleases } = trpc.stockTransactions.listByProject.useQuery({ projectId });

  // Change #5 — one money-free view of every material that went out for this
  // project, from BOTH sources: billing inventory lines (deducted via reconcile,
  // held in materialsIssued) and "Project Use" releases. If the SAME item shows
  // up in both, it may have been counted twice — we flag it as a reminder only,
  // never blocking anything. No price or total is involved here.
  const combinedMaterials = useMemo(() => {
    type Row = { itemId: number; name: string; sku: string | null; billedQty: number; releasedTaken: number; releasedNet: number };
    const map = new Map<number, Row>();
    const get = (id: number, name: string, sku: string | null): Row => {
      let e = map.get(id);
      if (!e) { e = { itemId: id, name, sku, billedQty: 0, releasedTaken: 0, releasedNet: 0 }; map.set(id, e); }
      return e;
    };
    for (const m of ((project as any)?.materialsIssued ?? [])) {
      if (m?.itemId == null) continue;
      const e = get(m.itemId, m.itemName || m.sku || `Item #${m.itemId}`, m.sku ?? null);
      e.billedQty += Number(m.quantity || 0);
    }
    for (const r of (projectUseReleases ?? [])) {
      if ((r as any)?.itemId == null) continue;
      const e = get((r as any).itemId, (r as any).itemName || (r as any).sku || `Item #${(r as any).itemId}`, (r as any).sku ?? null);
      e.releasedTaken += Number((r as any).taken || 0);
      e.releasedNet += Number((r as any).notReturned || 0);
    }
    const rows = Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
    const conflicts = rows.filter((e) => e.billedQty > 0 && e.releasedTaken > 0);
    return { rows, conflicts };
  }, [project, projectUseReleases]);

  // Surface inventory changes from a materials reconcile: refresh stock views and
  // warn (don't block) if any item was driven below zero.
  const notifyMaterials = (m: any) => {
    if (!m) return;
    utils.inventory.invalidate();
    if (m.shortfalls?.length) {
      toast.message(`⚠️ Low stock: ${m.shortfalls.map((s: any) => `${s.name} (short ${s.short})`).join(", ")}`);
    }
  };
  const updateMutation = trpc.projects.update.useMutation({
    onSuccess: (data: any) => { toast.success("Project updated"); setIsEditOpen(false); utils.projects.getById.invalidate({ id: projectId }); notifyMaterials(data?.materials); },
    onError: (err: any) => toast.error(err.message),
  });
  const updateStageMutation = trpc.projects.updateStage.useMutation({
    onSuccess: () => {
      toast.success("Stage updated");
      setIsStageDialogOpen(false);
      setStageNotes("");
      utils.projects.getById.invalidate({ id: projectId });
      utils.projects.getHistory.invalidate({ projectId });
    },
    onError: (err: any) => toast.error(err.message),
  });

  // Change #2 — recording a return from a "Project Use" release.
  const [returningRelease, setReturningRelease] = useState<any>(null);
  const [returnGood, setReturnGood] = useState("");
  const [returnDamaged, setReturnDamaged] = useState("");
  const [returnNotes, setReturnNotes] = useState("");
  const createReturnMutation = trpc.stockTransactions.createReturn.useMutation({
    onSuccess: () => {
      toast.success("Return recorded");
      setReturningRelease(null);
      setReturnGood(""); setReturnDamaged(""); setReturnNotes("");
      utils.stockTransactions.listByProject.invalidate({ projectId });
    },
    onError: (err: any) => toast.error(err.message),
  });
  const submitReturn = () => {
    const good = returnGood ? parseFloat(returnGood) : 0;
    const damaged = returnDamaged ? parseFloat(returnDamaged) : 0;
    if (!(good > 0) && !(damaged > 0)) { toast.error("Enter a good or damaged quantity"); return; }
    if (good < 0 || damaged < 0) { toast.error("Quantities can't be negative"); return; }
    const stillOut = Number(returningRelease?.notReturned ?? 0);
    if (good + damaged > stillOut) { toast.error(`Only ${stillOut} of this release is still out`); return; }
    createReturnMutation.mutate({ releaseId: returningRelease.id, goodQty: good, damagedQty: damaged, notes: returnNotes || undefined });
  };

  /** Seed the dialog from the project: resolve its linked contact, prefill the address. */
  const openEditDialog = () => {
    const linked = project?.contactId ? contactOptions.find((c) => c.id === project.contactId) ?? null : null;
    setEditContact(linked);
    setEditAddress(project?.address || "");
    setIsEditOpen(true);
  };

  const handleContactChange = (contact: ContactOption | null) => {
    setEditContact(contact);
    if (contact) setEditAddress(contact.address || contact.city || "");
  };

  const handleEdit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    updateMutation.mutate({
      id: projectId,
      name: fd.get("name") as string,
      description: (fd.get("description") as string) || undefined,
      sizeOfSetup: (fd.get("sizeOfSetup") as string) || undefined,
      typeOfSetup: (fd.get("typeOfSetup") as string) || undefined,
      contactId: editContact?.id,
      // No contact picked? Keep whatever free-text name the project already had —
      // legacy projects predate contactId and must not be blanked on save.
      customerName: editContact ? contactFullName(editContact) : (project?.customerName || undefined),
      address: editAddress || undefined,
      startDate: (fd.get("startDate") as string) || undefined,
      targetCompletionDate: (fd.get("targetCompletionDate") as string) || undefined,
      opportunityId: fd.get("opportunityId") ? parseInt(fd.get("opportunityId") as string) : undefined,
      quotationId: fd.get("quotationId") ? parseInt(fd.get("quotationId") as string) : undefined,
      notes: (fd.get("notes") as string) || undefined,
      totalProjectAmount: (fd.get("totalProjectAmount") as string) || undefined,
    });
  };

  const handleStageUpdate = () => {
    if (!newStage) return;
    updateStageMutation.mutate({ id: projectId, stage: newStage, notes: stageNotes || undefined });
  };

  if (isLoading) {
    return (
      <div className="p-8 text-center text-muted-foreground">Loading project...</div>
    );
  }

  if (!project) {
    return (
      <div className="p-8 text-center text-muted-foreground">Project not found.</div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-4">
          <Button variant="ghost" size="sm" onClick={() => navigate("/projects")} className="text-muted-foreground">
            <ArrowLeft className="h-4 w-4 mr-1" /> Back
          </Button>
          <div>
            <h1 className="text-2xl font-bold text-foreground">{project.name}</h1>
            <p className="text-muted-foreground text-sm mt-0.5">{project.customerName || "No customer assigned"} {project.sizeOfSetup ? `• ${project.sizeOfSetup}` : ""} {project.typeOfSetup ? `• ${project.typeOfSetup}` : ""}</p>
          </div>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={openEditDialog} className="border-border">
            <Edit className="h-4 w-4 mr-2" /> Edit
          </Button>
          <Button onClick={() => { setNewStage(""); setIsStageDialogOpen(true); }} className="bg-primary text-primary-foreground">
            Update Stage
          </Button>
        </div>
      </div>

      {/* Progress Stepper */}
      <Card className="bg-card border-border">
        <CardContent className="p-6">
          <ProgressStepper currentStage={project.stage} />
        </CardContent>
      </Card>

      {/* Tabs: Details / History */}
      <Tabs defaultValue="details" className="w-full">
        <TabsList className="bg-muted/30 border border-border">
          <TabsTrigger value="details">Project Details</TabsTrigger>
          <TabsTrigger value="payments">Payments</TabsTrigger>
          <TabsTrigger value="net-metering">Net Metering</TabsTrigger>
          <TabsTrigger value="nm-payments">NM Payments</TabsTrigger>
          <TabsTrigger value="history">Status History</TabsTrigger>
          <TabsTrigger value="receipts">Receipts</TabsTrigger>
        </TabsList>

        <TabsContent value="details" className="mt-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Card className="bg-card border-border">
              <CardHeader><CardTitle className="text-foreground text-lg">Project Information</CardTitle></CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <p className="text-xs text-muted-foreground">Project Name</p>
                    <p className="text-foreground font-medium">{project.name}</p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Type of Setup</p>
                    <p className="text-foreground">{project.typeOfSetup || "-"}</p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Size of Setup</p>
                    <p className="text-foreground">{project.sizeOfSetup || "-"}</p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Current Stage</p>
                    <Badge className={`${STAGES.find(s => s.value === project.stage)?.bgColor || "bg-muted"} text-white text-xs mt-1`}>
                      {STAGES.find(s => s.value === project.stage)?.label || project.stage}
                    </Badge>
                  </div>
                </div>
                {project.description && (
                  <div>
                    <p className="text-xs text-muted-foreground">Description</p>
                    <p className="text-foreground text-sm mt-1">{project.description}</p>
                  </div>
                )}
                {project.notes && (
                  <div>
                    <p className="text-xs text-muted-foreground">Notes</p>
                    <p className="text-foreground text-sm mt-1">{project.notes}</p>
                  </div>
                )}
              </CardContent>
            </Card>

            <Card className="bg-card border-border">
              <CardHeader><CardTitle className="text-foreground text-lg">Customer & Schedule</CardTitle></CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <p className="text-xs text-muted-foreground">Customer Name</p>
                    <p className="text-foreground">{project.customerName || "-"}</p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Address / Location</p>
                    <p className="text-foreground">{project.address || "-"}</p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Start Date</p>
                    <p className="text-foreground">{project.startDate ? new Date(project.startDate).toLocaleDateString() : "-"}</p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Target Completion</p>
                    <p className="text-foreground">{project.targetCompletionDate ? new Date(project.targetCompletionDate).toLocaleDateString() : "-"}</p>
                  </div>
                  {project.completedDate && (
                    <div>
                      <p className="text-xs text-muted-foreground">Completed Date</p>
                      <p className="text-green-400">{new Date(project.completedDate).toLocaleDateString()}</p>
                    </div>
                  )}
                </div>
                {project.opportunityId && (
                  <div>
                    <p className="text-xs text-muted-foreground">Linked Opportunity</p>
                    <p className="text-primary cursor-pointer hover:underline" onClick={() => navigate("/opportunities")}>Opportunity #{project.opportunityId}</p>
                  </div>
                )}
                {project.quotationId && (
                  <div>
                    <p className="text-xs text-muted-foreground">Linked Quotation</p>
                    <p className="text-primary cursor-pointer hover:underline" onClick={() => navigate("/quotations")}>Quotation #{project.quotationId}</p>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Change #1 — materials released to this project via "Project Use" Stock Out.
              Read-only, for tracing only; it is NOT part of any price or total. */}
          <Card className="bg-card border-border mt-6">
            <CardHeader><CardTitle className="text-foreground text-lg">Project Use Releases</CardTitle></CardHeader>
            <CardContent>
              <p className="text-xs text-muted-foreground mb-3">Items taken from stock for this project via a “Project Use” withdrawal. For tracing only — not added to any billing total.</p>
              {!projectUseReleases || projectUseReleases.length === 0 ? (
                <p className="text-sm text-muted-foreground">No Project Use releases linked to this project yet.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full">
                    <thead>
                      <tr className="border-b border-border">
                        <th className="text-left py-2 px-3 text-xs font-medium text-muted-foreground">Date</th>
                        <th className="text-left py-2 px-3 text-xs font-medium text-muted-foreground">Item</th>
                        <th className="text-right py-2 px-3 text-xs font-medium text-muted-foreground">Taken</th>
                        <th className="text-right py-2 px-3 text-xs font-medium text-muted-foreground">Returned good</th>
                        <th className="text-right py-2 px-3 text-xs font-medium text-muted-foreground">Damaged</th>
                        <th className="text-right py-2 px-3 text-xs font-medium text-muted-foreground">Not returned</th>
                        <th className="text-right py-2 px-3 text-xs font-medium text-muted-foreground"></th>
                      </tr>
                    </thead>
                    <tbody>
                      {projectUseReleases.map((r: any) => (
                        <tr key={r.id} className="border-b border-border/50">
                          <td className="py-2 px-3 text-sm text-muted-foreground align-top">{new Date(r.createdAt).toLocaleDateString()}</td>
                          <td className="py-2 px-3 text-sm text-foreground align-top">
                            {r.itemName || `Item #${r.itemId}`}{r.sku ? <span className="text-muted-foreground"> ({r.sku})</span> : null}
                            {r.returns && r.returns.length > 0 && (
                              <div className="mt-1 space-y-0.5">
                                {r.returns.map((ret: any) => (
                                  <div key={ret.id} className="text-xs text-muted-foreground">
                                    ↩ {new Date(ret.createdAt).toLocaleDateString()}: {ret.goodQty > 0 ? `${ret.goodQty} good` : ""}{ret.goodQty > 0 && ret.damagedQty > 0 ? ", " : ""}{ret.damagedQty > 0 ? `${ret.damagedQty} damaged` : ""}{ret.notes ? ` — ${ret.notes}` : ""}
                                  </div>
                                ))}
                              </div>
                            )}
                          </td>
                          <td className="py-2 px-3 text-sm text-right text-foreground font-medium align-top">{r.taken}</td>
                          <td className="py-2 px-3 text-sm text-right text-green-400 align-top">{r.returnedGood || 0}</td>
                          <td className="py-2 px-3 text-sm text-right text-orange-400 align-top">{r.returnedDamaged || 0}</td>
                          <td className="py-2 px-3 text-sm text-right text-foreground align-top">{r.notReturned}</td>
                          <td className="py-2 px-3 text-right align-top">
                            {r.notReturned > 0 && (
                              <Button size="sm" variant="outline" className="border-border h-7 text-xs" onClick={() => { setReturningRelease(r); setReturnGood(""); setReturnDamaged(""); setReturnNotes(""); }}>
                                Return items
                              </Button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Change #5 — combined, money-free view of all materials used for this
              project, with a double-deduction reminder (warn only, never blocks). */}
          <Card className="bg-card border-border mt-6">
            <CardHeader><CardTitle className="text-foreground text-lg">Materials Used — All Sources</CardTitle></CardHeader>
            <CardContent>
              <p className="text-xs text-muted-foreground mb-3">Everything that left stock for this project, from both the billing (measured extras) and “Project Use” releases. Quantities only — no prices here.</p>
              {combinedMaterials.conflicts.length > 0 && (
                <div className="mb-3 rounded-md border border-orange-500/40 bg-orange-500/10 p-3 text-sm">
                  <p className="font-medium text-orange-400">⚠ Possible double-count — please check</p>
                  <p className="text-xs text-muted-foreground mt-1">
                    {combinedMaterials.conflicts.map((c) => c.name).join(", ")} {combinedMaterials.conflicts.length === 1 ? "appears" : "appear"} both on the billing and as a Project Use release. If the same items were really used only once, make sure they aren’t counted twice. This is only a reminder — nothing is blocked or changed.
                  </p>
                </div>
              )}
              {combinedMaterials.rows.length === 0 ? (
                <p className="text-sm text-muted-foreground">No materials recorded for this project yet.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full">
                    <thead>
                      <tr className="border-b border-border">
                        <th className="text-left py-2 px-3 text-xs font-medium text-muted-foreground">Item</th>
                        <th className="text-right py-2 px-3 text-xs font-medium text-muted-foreground">On billing</th>
                        <th className="text-right py-2 px-3 text-xs font-medium text-muted-foreground">Project Use taken</th>
                        <th className="text-right py-2 px-3 text-xs font-medium text-muted-foreground">Project Use still out</th>
                      </tr>
                    </thead>
                    <tbody>
                      {combinedMaterials.rows.map((e) => {
                        const both = e.billedQty > 0 && e.releasedTaken > 0;
                        return (
                          <tr key={e.itemId} className={`border-b border-border/50 ${both ? "bg-orange-500/5" : ""}`}>
                            <td className="py-2 px-3 text-sm text-foreground">
                              {both && <span title="On billing and Project Use">⚠ </span>}
                              {e.name}{e.sku ? <span className="text-muted-foreground"> ({e.sku})</span> : null}
                            </td>
                            <td className="py-2 px-3 text-sm text-right text-foreground">{e.billedQty || "—"}</td>
                            <td className="py-2 px-3 text-sm text-right text-foreground">{e.releasedTaken || "—"}</td>
                            <td className="py-2 px-3 text-sm text-right text-foreground">{e.releasedTaken ? e.releasedNet : "—"}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                  <p className="text-[11px] text-muted-foreground mt-2">“On billing” = inventory items on this project’s billing (deducted when saved). “Project Use” = items released via a Project Use stock-out; “still out” is after any returns.</p>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="history" className="mt-4">
          <Card className="bg-card border-border">
            <CardHeader><CardTitle className="text-foreground text-lg">Status Change History</CardTitle></CardHeader>
            <CardContent>
              {!history?.length ? (
                <p className="text-muted-foreground text-sm">No status changes recorded yet.</p>
              ) : (
                <div className="space-y-4">
                  {history.map((entry: any) => (
                    <div key={entry.id} className="flex items-start gap-4 p-3 rounded-md border border-border/30 bg-muted/10">
                      <div className="mt-1">
                        <Clock className="h-4 w-4 text-muted-foreground" />
                      </div>
                      <div className="flex-1">
                        <div className="flex items-center gap-2">
                          {entry.fromStage && (
                            <>
                              <Badge variant="outline" className="text-xs border-border">{STAGES.find(s => s.value === entry.fromStage)?.label || entry.fromStage}</Badge>
                              <span className="text-muted-foreground">→</span>
                            </>
                          )}
                          <Badge className={`${STAGES.find(s => s.value === entry.toStage)?.bgColor || "bg-muted"} text-white text-xs`}>
                            {STAGES.find(s => s.value === entry.toStage)?.label || entry.toStage}
                          </Badge>
                        </div>
                        {entry.notes && <p className="text-sm text-muted-foreground mt-1">{entry.notes}</p>}
                        <p className="text-xs text-muted-foreground mt-2">
                          by {entry.changedByName || "Unknown"} • {new Date(entry.createdAt).toLocaleString()}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="payments" className="mt-4">
          <PaymentsSection projectId={projectId} />
        </TabsContent>

        <TabsContent value="net-metering" className="mt-4">
          <NetMeteringSection projectId={projectId} project={project} />
        </TabsContent>

        <TabsContent value="nm-payments" className="mt-4">
          <NetMeteringPaymentsSection projectId={projectId} />
        </TabsContent>

        <TabsContent value="receipts" className="mt-4">
          <ReceiptHistorySection projectId={projectId} />
        </TabsContent>
      </Tabs>

      {/* Change #2 — Return items from a Project Use release */}
      <Dialog open={!!returningRelease} onOpenChange={(open) => { if (!open) setReturningRelease(null); }}>
        <DialogContent className="max-w-md bg-card border-border">
          <DialogHeader><DialogTitle className="text-foreground">Return items to warehouse</DialogTitle></DialogHeader>
          {returningRelease && (
            <div className="space-y-4">
              <div className="text-sm text-muted-foreground">
                <span className="text-foreground font-medium">{returningRelease.itemName || `Item #${returningRelease.itemId}`}</span>
                {returningRelease.sku ? ` (${returningRelease.sku})` : ""} · taken {returningRelease.taken} · <span className="text-foreground">{returningRelease.notReturned} still out</span>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <Label>Returned good</Label>
                  <Input type="number" min="0" step="any" value={returnGood} onChange={(e) => setReturnGood(e.target.value)} placeholder="0" className="bg-input border-border" />
                  <p className="text-xs text-muted-foreground mt-1">Back to sellable stock.</p>
                </div>
                <div>
                  <Label>Returned damaged</Label>
                  <Input type="number" min="0" step="any" value={returnDamaged} onChange={(e) => setReturnDamaged(e.target.value)} placeholder="0" className="bg-input border-border" />
                  <p className="text-xs text-muted-foreground mt-1">To for-disposal, not sellable.</p>
                </div>
              </div>
              <div>
                <Label>Notes (optional)</Label>
                <Textarea value={returnNotes} onChange={(e) => setReturnNotes(e.target.value)} placeholder="e.g. 1 panel cracked in transit" className="bg-input border-border" rows={2} />
              </div>
              <p className="text-xs text-muted-foreground">You can record more than one return as items come back. You can’t return more than the {returningRelease.notReturned} still out.</p>
              <Button onClick={submitReturn} disabled={createReturnMutation.isPending} className="w-full bg-primary text-primary-foreground">
                {createReturnMutation.isPending ? "Recording..." : "Record return"}
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Update Stage Dialog */}
      <Dialog open={isStageDialogOpen} onOpenChange={setIsStageDialogOpen}>
        <DialogContent className="max-w-md bg-card border-border">
          <DialogHeader><DialogTitle className="text-foreground">Update Project Stage</DialogTitle></DialogHeader>
          <div className="space-y-4">
            <div>
              <Label>Current Stage</Label>
              <Badge className={`${STAGES.find(s => s.value === project.stage)?.bgColor || "bg-muted"} text-white text-xs mt-1 block w-fit`}>
                {STAGES.find(s => s.value === project.stage)?.label || project.stage}
              </Badge>
            </div>
            <div>
              <Label>Move to Stage *</Label>
              <select value={newStage} onChange={(e) => setNewStage(e.target.value)} className="w-full rounded-md border border-border bg-input px-3 py-2 text-sm text-foreground">
                <option value="">Select new stage...</option>
                {STAGES.filter(s => s.value !== project.stage).map((s) => (
                  <option key={s.value} value={s.value}>{s.label}</option>
                ))}
              </select>
            </div>
            <div>
              <Label>Notes (optional)</Label>
              <Textarea value={stageNotes} onChange={(e) => setStageNotes(e.target.value)} placeholder="Reason for stage change..." className="bg-input border-border" rows={3} />
            </div>
            <Button onClick={handleStageUpdate} disabled={!newStage || updateStageMutation.isPending} className="w-full bg-primary text-primary-foreground">
              {updateStageMutation.isPending ? "Updating..." : "Update Stage"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Edit Project Dialog */}
      <Dialog open={isEditOpen} onOpenChange={setIsEditOpen}>
        <DialogContent className="max-w-2xl bg-card border-border max-h-[85vh] overflow-y-auto">
          <DialogHeader><DialogTitle className="text-foreground">Edit Project</DialogTitle></DialogHeader>
          <form onSubmit={handleEdit} className="space-y-4">
            <div><Label>Project Name *</Label><Input name="name" defaultValue={project.name} required className="bg-input border-border" /></div>
            <div><Label>Description</Label><Textarea name="description" defaultValue={project.description || ""} className="bg-input border-border" rows={2} /></div>
            <div className="grid grid-cols-2 gap-4">
              <div><Label>Size of Setup</Label><Input name="sizeOfSetup" defaultValue={project.sizeOfSetup || ""} className="bg-input border-border" /></div>
              <div>
                <Label>Type of Setup</Label>
                <select name="typeOfSetup" defaultValue={project.typeOfSetup || ""} className="w-full rounded-md border border-border bg-input px-3 py-2 text-sm text-foreground">
                  <option value="">-- Select Type --</option>
                  {setupTypes?.map((opt: any) => <option key={opt.id} value={opt.value}>{opt.value}</option>)}
                </select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label>Customer Name</Label>
                <ContactCombobox
                  value={editContact}
                  onChange={handleContactChange}
                  fallbackLabel={project.customerName}
                  placeholder="Search contacts..."
                />
              </div>
              <div>
                <Label>Address / Location</Label>
                <Input
                  value={editAddress}
                  onChange={(e) => setEditAddress(e.target.value)}
                  className="bg-input border-border"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div><Label>Total Project Amount</Label><Input name="totalProjectAmount" type="number" step="0.01" defaultValue={project.totalProjectAmount || ""} placeholder="0.00" className="bg-input border-border" /></div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div><Label>Start Date</Label><Input name="startDate" type="date" defaultValue={project.startDate ? new Date(project.startDate).toISOString().split("T")[0] : ""} className="bg-input border-border" /></div>
              <div><Label>Target Completion</Label><Input name="targetCompletionDate" type="date" defaultValue={project.targetCompletionDate ? new Date(project.targetCompletionDate).toISOString().split("T")[0] : ""} className="bg-input border-border" /></div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label>Linked Opportunity</Label>
                <select name="opportunityId" defaultValue={project.opportunityId || ""} className="w-full rounded-md border border-border bg-input px-3 py-2 text-sm text-foreground">
                  <option value="">-- None --</option>
                  {opportunitiesList?.map((opp: any) => <option key={opp.id} value={opp.id}>{opp.title}</option>)}
                </select>
              </div>
              <div>
                <Label>Linked Quotation</Label>
                <select name="quotationId" defaultValue={project.quotationId || ""} className="w-full rounded-md border border-border bg-input px-3 py-2 text-sm text-foreground">
                  <option value="">-- None --</option>
                  {quotationsList?.items?.map((q: any) => <option key={q.id} value={q.id}>{q.quoteNumber} - {q.customerName || "Unnamed"}</option>)}
                </select>
              </div>
            </div>
            <div><Label>Notes</Label><Textarea name="notes" defaultValue={project.notes || ""} className="bg-input border-border" rows={2} /></div>
            <Button type="submit" disabled={updateMutation.isPending} className="w-full bg-primary text-primary-foreground">
              {updateMutation.isPending ? "Saving..." : "Save Changes"}
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// Deposit badge for a project payment: none / not deposited / awaiting admin / verified.
function depositBadge(status: string) {
  if (status === "approved") return <Badge className="bg-green-500/20 text-green-400 border-green-500/30">Deposit verified</Badge>;
  if (status === "pending_approval") return <Badge className="bg-yellow-500/20 text-yellow-400 border-yellow-500/30">Awaiting verification</Badge>;
  if (status === "not_deposited") return <Badge className="bg-orange-500/20 text-orange-400 border-orange-500/30">Not deposited</Badge>;
  return <Badge variant="outline" className="text-muted-foreground">No deposit info</Badge>;
}

function PaymentsSection({ projectId }: { projectId: number }) {
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState("");
  const [discountOpen, setDiscountOpen] = useState(false);
  const [discountValue, setDiscountValue] = useState("");
  const utils = trpc.useUtils();
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";
  const canDiscount = user?.role === "admin" || user?.role === "subadmin";
  const canDeposit = user?.role === "admin" || user?.role === "subadmin";
  // Deposit tracking (where each payment was banked) + admin verification.
  const [depositing, setDepositing] = useState<any>(null);
  const [depAccount, setDepAccount] = useState("");
  const [depDeposited, setDepDeposited] = useState(true);
  const [depDate, setDepDate] = useState("");
  const [depReference, setDepReference] = useState("");
  const [depNotes, setDepNotes] = useState("");

  const { data: payments } = trpc.projects.getPayments.useQuery({ projectId });
  const { data: summary } = trpc.projects.paymentSummary.useQuery({ projectId });
  const { data: depositAccounts } = trpc.config.getOptions.useQuery({ category: "deposit_account" });
  const setDepositMutation = trpc.projects.setPaymentDeposit.useMutation({
    onSuccess: () => { toast.success("Deposit saved"); setDepositing(null); utils.projects.getPayments.invalidate({ projectId }); },
    onError: (err: any) => toast.error(err.message),
  });
  const setDepositApprovalMutation = trpc.projects.setPaymentDepositApproval.useMutation({
    onSuccess: () => { toast.success("Deposit verification updated"); utils.projects.getPayments.invalidate({ projectId }); },
    onError: (err: any) => toast.error(err.message),
  });
  // Keep the deposit dialog pointed at the latest payment data (esp. after verify).
  const depositingLive = depositing ? (payments ?? []).find((p: any) => p.id === depositing.id) ?? depositing : null;
  const openDeposit = (p: any) => {
    setDepositing(p);
    setDepAccount(p.depositAccount ?? "");
    setDepDeposited(p.deposited ?? true);
    setDepDate(p.depositDate ? new Date(p.depositDate).toISOString().slice(0, 10) : new Date().toISOString().slice(0, 10));
    setDepReference(p.depositReference ?? "");
    setDepNotes(p.depositNotes ?? "");
  };
  const handleSaveDeposit = () => {
    if (depDeposited && !depAccount) { toast.error("Choose the account it was deposited to."); return; }
    setDepositMutation.mutate({ paymentId: depositing.id, deposited: depDeposited, depositAccount: depAccount || undefined, depositDate: depDate || undefined, reference: depReference || undefined, notes: depNotes || undefined });
  };
  const setDiscountMutation = trpc.projects.setDiscount.useMutation({
    onSuccess: () => { toast.success("Discount updated"); setDiscountOpen(false); utils.projects.paymentSummary.invalidate({ projectId }); utils.projects.getById.invalidate({ id: projectId }); },
    onError: (err: any) => toast.error(err.message),
  });
  const openDiscount = () => { setDiscountValue(summary && Number(summary.discount) > 0 ? String(summary.discount) : ""); setDiscountOpen(true); };
  const handleSaveDiscount = () => {
    const d = parseFloat(discountValue) || 0;
    if (d < 0) { toast.error("Discount can't be negative."); return; }
    if (summary && d > Number(summary.subtotal)) { toast.error(`Discount can't exceed the ${formatPHP(summary.subtotal)} project price.`); return; }
    setDiscountMutation.mutate({ projectId, discount: d });
  };
  const { data: paymentMethods } = trpc.config.getOptions.useQuery({ category: "payment_method" });

  // --- Project Billing (contract amount + additions = what the client owes) ---
  // Additions are usually inventory items (qty × unit price); a line can also be
  // a free-text lump sum like the contract amount. Saving reconciles stock for
  // inventory-linked lines (see reconcileProjectMaterials): adding/raising a qty
  // deducts stock, lowering/removing it returns stock. Free-text lines never move
  // stock. billingPreview surfaces the exact change before save (Change #3).
  type BillRow = { description: string; inventoryItemId: number | null; sku: string | null; quantity: string; unitPrice: string };
  const emptyBillRow = (): BillRow => ({ description: "", inventoryItemId: null, sku: null, quantity: "1", unitPrice: "" });
  const [isBillingOpen, setIsBillingOpen] = useState(false);
  const [billRows, setBillRows] = useState<BillRow[]>([emptyBillRow()]);
  const [billNotes, setBillNotes] = useState("");
  const [itemPickerOpen, setItemPickerOpen] = useState(false);
  const { data: billing } = trpc.projectBillings.get.useQuery({ projectId });
  const { data: inventoryList } = trpc.inventory.listAll.useQuery();
  // The project (for its linked quotation) and that quotation's line items.
  const { data: project } = trpc.projects.getById.useQuery({ id: projectId });
  const { data: quotationItems } = trpc.quotations.getItems.useQuery(
    { quotationId: project?.quotationId ?? 0 },
    { enabled: !!project?.quotationId }
  );

  // Linked quotation's items mapped to editable billing rows.
  const quotationRows = (): BillRow[] =>
    (quotationItems ?? []).map((it: any) => ({
      description: it.description ?? "",
      inventoryItemId: it.itemType === "inventory" ? (it.itemId ?? null) : null,
      sku: null,
      quantity: String(it.quantity ?? 1),
      unitPrice: String(it.unitPrice ?? ""),
    }));

  const saveBillingMutation = trpc.projectBillings.save.useMutation({
    onSuccess: (data: any) => {
      const issued = data?.materials?.issued?.length || 0;
      const returned = data?.materials?.returned?.length || 0;
      toast.success(`Billing ${data.billingNumber} saved${issued ? ` — ${issued} item(s) deducted from inventory` : returned ? ` — ${returned} item(s) returned to inventory` : ""}`);
      utils.projectBillings.get.invalidate({ projectId });
      utils.projects.getById.invalidate({ id: projectId });
      utils.inventory.invalidate();
      const shortfalls = data?.materials?.shortfalls;
      if (shortfalls?.length) {
        toast.message(`⚠️ Low stock: ${shortfalls.map((s: any) => `${s.name} (short ${s.short})`).join(", ")}`);
      }
    },
    onError: (err: any) => toast.error(err.message),
  });

  const rowTotal = (r: BillRow) => (parseFloat(r.quantity) || 0) * (parseFloat(r.unitPrice) || 0);

  // Seed the editor when opening: the saved billing if there is one, otherwise
  // the project's contract amount as the first (editable) line.
  const openBilling = () => {
    if (billing?.items?.length) {
      setBillRows(billing.items.map((it: any) => ({
        description: it.description ?? "",
        inventoryItemId: it.inventoryItemId ?? null,
        sku: it.sku ?? null,
        quantity: String(it.quantity ?? 1),
        unitPrice: String(it.unitPrice ?? it.amount ?? ""),
      })));
      setBillNotes(billing.notes ?? "");
    } else {
      // No saved billing yet: seed the contract amount (if any) plus every line
      // item from the linked quotation. If there's no contract amount, the
      // quotation lines become the whole billing ("quotation takes over").
      // Use the RAW base contract here (not the all-inclusive total) so the
      // seeded billing doesn't double-count the quotation added below.
      const contract = Number(summary?.baseContractAmount || 0);
      const rows: BillRow[] = [];
      if (contract > 0) {
        rows.push({ description: "Project contract amount", inventoryItemId: null, sku: null, quantity: "1", unitPrice: String(contract) });
      }
      rows.push(...quotationRows());
      setBillRows(rows.length ? rows : [emptyBillRow()]);
      setBillNotes("");
    }
    setIsBillingOpen(true);
  };

  const addInventoryRow = (item: any) => {
    setBillRows((rows) => [...rows, {
      description: item.name,
      inventoryItemId: item.id,
      sku: item.sku ?? null,
      quantity: "1",
      unitPrice: item.sellingPrice != null ? String(item.sellingPrice) : "",
    }]);
    setItemPickerOpen(false);
  };

  // Append the linked quotation's items to the current rows (manual re-pull).
  const pullQuotation = () => {
    const rows = quotationRows();
    if (rows.length === 0) { toast.error("No linked quotation, or it has no items."); return; }
    setBillRows((prev) => {
      const kept = prev.filter((r) => r.description.trim() || r.unitPrice);
      return [...kept, ...rows];
    });
    toast.success(`Added ${rows.length} item(s) from the linked quotation`);
  };

  const billTotal = billRows.reduce((s, r) => s + rowTotal(r), 0);

  // Change #3 — before saving an edit to the measured extras, preview exactly
  // what will change: which items return to / come off stock, and how the
  // customer's total moves. Stock and charge always move together (a fair
  // correction), so staff see both before they commit.
  const currentIssued = useMemo(() => {
    const m = new Map<number, { name: string; qty: number }>();
    for (const it of ((project as any)?.materialsIssued ?? [])) {
      m.set(it.itemId, { name: it.itemName || it.sku || `#${it.itemId}`, qty: Number(it.quantity || 0) });
    }
    return m;
  }, [project]);

  const billingPreview = useMemo(() => {
    const desired = new Map<number, { name: string; qty: number }>();
    for (const r of billRows) {
      const qty = parseFloat(r.quantity) || 0;
      if (r.inventoryItemId && qty > 0) {
        const prev = desired.get(r.inventoryItemId);
        const name = r.description?.trim() || r.sku || `#${r.inventoryItemId}`;
        desired.set(r.inventoryItemId, { name: prev?.name || name, qty: (prev?.qty || 0) + qty });
      }
    }
    const ids = new Set<number>([...Array.from(currentIssued.keys()), ...Array.from(desired.keys())]);
    const stockChanges: { name: string; delta: number }[] = [];
    ids.forEach((id) => {
      const was = currentIssued.get(id)?.qty || 0;
      const now = desired.get(id)?.qty || 0;
      const delta = now - was; // >0 = deduct more from stock; <0 = return to stock
      if (delta !== 0) stockChanges.push({ name: desired.get(id)?.name || currentIssued.get(id)?.name || `#${id}`, delta });
    });
    const oldTotal = Number((billing as any)?.total || 0);
    return { stockChanges, oldTotal, newTotal: billTotal, totalDelta: billTotal - oldTotal, hasBilling: !!billing };
  }, [billRows, currentIssued, billing, billTotal]);

  const handleSaveBilling = () => {
    const items = billRows
      .filter(r => r.description.trim() && r.unitPrice !== "" && parseFloat(r.unitPrice) >= 0 && parseFloat(r.quantity) > 0)
      .map(r => ({
        description: r.description.trim(),
        inventoryItemId: r.inventoryItemId,
        sku: r.sku,
        quantity: parseFloat(r.quantity),
        unitPrice: parseFloat(r.unitPrice),
      }));
    if (items.length === 0) { toast.error("Add at least one entry with a description, quantity and unit price"); return; }
    saveBillingMutation.mutate({ projectId, items, notes: billNotes || undefined });
  };

  const addMutation = trpc.projects.addPayment.useMutation({
    onSuccess: () => {
      toast.success("Payment recorded");
      setIsAddOpen(false);
      setPaymentMethod("");
      utils.projects.getPayments.invalidate({ projectId });
      utils.projects.paymentSummary.invalidate({ projectId });
    },
    onError: (err: any) => toast.error(err.message),
  });
  const deleteMutation = trpc.projects.deletePayment.useMutation({
    onSuccess: () => {
      toast.success("Payment deleted");
      utils.projects.getPayments.invalidate({ projectId });
      utils.projects.paymentSummary.invalidate({ projectId });
    },
    onError: (err: any) => toast.error(err.message),
  });
  const ackMutationRaw = trpc.acknowledgements.createForProjectPayment.useMutation({
    onError: (err: any) => toast.error(err.message),
  });
  const handleAck = async (paymentId: number) => {
    const printWindow = window.open('about:blank', '_blank');
    try {
      const data = await ackMutationRaw.mutateAsync({ paymentId });
      toast.success(`Acknowledgement Receipt ${data.receiptNumber} generated`);
      if (printWindow && data.id) {
        printWindow.location.href = `/api/acknowledgement-receipts/${data.id}/print`;
      }
    } catch {
      if (printWindow) printWindow.close();
    }
  };

  const handleAdd = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    addMutation.mutate({
      projectId,
      paymentDate: fd.get("paymentDate") as string,
      amount: fd.get("amount") as string,
      paymentMethod: paymentMethod || undefined,
      paymentReference: (fd.get("paymentReference") as string) || undefined,
      notes: (fd.get("notes") as string) || undefined,
    });
  };

  const statusColor = summary?.status === "fully_paid" ? "bg-green-500/20 text-green-400" : summary?.status === "partially_paid" ? "bg-yellow-500/20 text-yellow-400" : "bg-red-500/20 text-red-400";
  const statusLabel = summary?.status === "fully_paid" ? "Fully Paid" : summary?.status === "partially_paid" ? "Partially Paid" : "Unpaid";

  return (
    <div className="space-y-4">
      {/* Payment Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <Card className="bg-card border-border">
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Total Project Price</p>
            <p className="text-xl font-bold text-foreground">{summary?.totalProjectAmount ? formatPHP(summary.totalProjectAmount) : "Not set"}</p>
            {summary && Number(summary.discount) > 0 && (
              <p className="mt-1 text-[11px] text-amber-400">{formatPHP(summary.subtotal)} − {formatPHP(summary.discount)} discount</p>
            )}
            {summary && summary.totalSource === "billing" ? (
              <p className="mt-0.5 text-[11px] text-muted-foreground">From saved billing (contract + add-ons)</p>
            ) : summary && Number(summary.linkedQuotationTotal) > 0 ? (
              <p className="mt-0.5 text-[11px] text-muted-foreground">Contract {formatPHP(summary.baseContractAmount)} + quotation {formatPHP(summary.linkedQuotationTotal)}</p>
            ) : null}
          </CardContent>
        </Card>
        <Card className="bg-card border-border">
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Total Paid</p>
            <p className="text-xl font-bold text-green-400">{formatPHP(summary?.totalPaid || 0)}</p>
          </CardContent>
        </Card>
        <Card className="bg-card border-border">
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Balance Remaining</p>
            <p className="text-xl font-bold text-orange-400">{formatPHP(summary?.balance || 0)}</p>
          </CardContent>
        </Card>
        <Card className="bg-card border-border">
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Payment Status</p>
            <Badge className={`${statusColor} text-sm mt-1`}>{statusLabel}</Badge>
          </CardContent>
        </Card>
      </div>

      {/* Payments List */}
      <Card className="bg-card border-border">
        <CardHeader className="pb-2">
          <div className="flex items-center justify-between">
            <CardTitle className="text-foreground text-lg flex items-center gap-2"><DollarSign className="h-5 w-5 text-green-400" /> Payment Records</CardTitle>
            <div className="flex flex-wrap gap-2">
              <Button onClick={openBilling} size="sm" variant="outline" className="border-border">
                <FileText className="h-4 w-4 mr-1" /> Project Billing
              </Button>
              {canDiscount && (
                <Button onClick={openDiscount} size="sm" variant="outline" className="border-amber-500/40 text-amber-400 hover:text-amber-300">
                  <Tag className="h-4 w-4 mr-1" /> {summary && Number(summary.discount) > 0 ? "Edit Discount" : "Discount"}
                </Button>
              )}
              <Button onClick={() => setIsAddOpen(true)} size="sm" className="bg-primary text-primary-foreground">
                <Plus className="h-4 w-4 mr-1" /> Add Payment
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {(project as any)?.materialsIssued?.length ? (
            <div className="mb-4 rounded-md border border-border bg-muted/20 p-3">
              <p className="text-xs font-medium text-muted-foreground flex items-center gap-1"><Package className="h-3.5 w-3.5" /> Materials deducted from inventory</p>
              <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-foreground">
                {(project as any).materialsIssued.map((m: any) => (
                  <span key={m.itemId}>{m.itemName || `#${m.itemId}`}{m.sku ? ` (${m.sku})` : ""} — <span className="font-medium">{m.quantity}</span></span>
                ))}
              </div>
            </div>
          ) : null}
          {!payments?.length ? (
            <p className="text-muted-foreground text-sm py-4 text-center">No payments recorded yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-muted-foreground">
                    <th className="text-left py-2 px-3">Date</th>
                    <th className="text-right py-2 px-3">Amount</th>
                    <th className="text-left py-2 px-3">Method</th>
                    <th className="text-left py-2 px-3">Reference</th>
                    <th className="text-left py-2 px-3">Notes</th>
                    <th className="text-left py-2 px-3">Recorded By</th>
                    <th className="text-left py-2 px-3">Deposit</th>
                    <th className="text-right py-2 px-3"></th>
                  </tr>
                </thead>
                <tbody>
                  {payments.map((p: any) => (
                    <tr key={p.id} className="border-b border-border/30 hover:bg-muted/10">
                      <td className="py-2 px-3 text-foreground">{new Date(p.paymentDate).toLocaleDateString()}</td>
                      <td className="py-2 px-3 text-right font-medium text-green-400">{formatPHP(p.amount)}</td>
                      <td className="py-2 px-3 text-foreground">{p.paymentMethod || "-"}</td>
                      <td className="py-2 px-3 text-foreground">{p.paymentReference || "-"}</td>
                      <td className="py-2 px-3 text-muted-foreground">{p.notes || "-"}</td>
                      <td className="py-2 px-3 text-muted-foreground text-xs">{p.createdByName || "-"}</td>
                      <td className="py-2 px-3">
                        <div className="flex flex-col items-start gap-0.5">
                          {depositBadge(p.depositStatus)}
                          {p.depositAccount && <span className="text-[11px] text-muted-foreground">{p.depositAccount}</span>}
                        </div>
                      </td>
                      <td className="py-2 px-3 text-right flex items-center gap-1 justify-end">
                        {canDeposit && (
                          <Button variant="ghost" size="sm" onClick={() => openDeposit(p)} title="Record / verify deposit" className="text-amber-400 hover:text-amber-300 h-7 w-7 p-0">
                            <Building2 className="h-3.5 w-3.5" />
                          </Button>
                        )}
                        <Button variant="ghost" size="sm" onClick={() => handleAck(p.id)} title="Generate Acknowledgement Receipt" className="text-blue-400 hover:text-blue-300 h-7 w-7 p-0">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                        </Button>
                        {p.lastAckId && (
                          <Button variant="ghost" size="sm" onClick={() => window.open(`/api/acknowledgement-receipts/${p.lastAckId}/print`, '_blank')} title="Re-print last receipt" className="text-green-400 hover:text-green-300 h-7 w-7 p-0">
                            <FileText className="h-3.5 w-3.5" />
                          </Button>
                        )}
                        <Button variant="ghost" size="sm" onClick={() => deleteMutation.mutate({ id: p.id, projectId })} className="text-red-400 hover:text-red-300 h-7 w-7 p-0">
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Add Payment Dialog */}
      <Dialog open={isAddOpen} onOpenChange={setIsAddOpen}>
        <DialogContent className="max-w-md bg-card border-border">
          <DialogHeader><DialogTitle className="text-foreground">Record Payment</DialogTitle></DialogHeader>
          <form onSubmit={handleAdd} className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div><Label>Payment Date *</Label><Input name="paymentDate" type="date" required defaultValue={new Date().toISOString().split("T")[0]} className="bg-input border-border" /></div>
              <div><Label>Amount (PHP) *</Label><Input name="amount" type="number" step="0.01" min="0.01" required placeholder="0.00" className="bg-input border-border" /></div>
            </div>
            <div>
              <Label>Payment Method</Label>
              <Select value={paymentMethod} onValueChange={setPaymentMethod}>
                <SelectTrigger className="bg-input border-border"><SelectValue placeholder="Select method..." /></SelectTrigger>
                <SelectContent>
                  {paymentMethods?.map((m: any) => <SelectItem key={m.id} value={m.value}>{m.value}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div><Label>Reference (Check #, Transaction ID, etc.)</Label><Input name="paymentReference" className="bg-input border-border" placeholder="e.g. CHK-001234" /></div>
            <div><Label>Notes</Label><Textarea name="notes" className="bg-input border-border" rows={2} placeholder="Optional remarks..." /></div>
            <Button type="submit" disabled={addMutation.isPending} className="w-full bg-primary text-primary-foreground">
              {addMutation.isPending ? "Recording..." : "Record Payment"}
            </Button>
          </form>
        </DialogContent>
      </Dialog>

      {/* Discount Dialog — a fixed peso amount off the all-inclusive project price */}
      <Dialog open={discountOpen} onOpenChange={setDiscountOpen}>
        <DialogContent className="max-w-md bg-card border-border">
          <DialogHeader><DialogTitle className="text-foreground">Project Discount</DialogTitle></DialogHeader>
          <div className="space-y-4">
            <div className="rounded-md border border-border p-3 text-sm space-y-1">
              <div className="flex justify-between"><span className="text-muted-foreground">Project price (before discount)</span><span className="tabular-nums text-foreground">{summary ? formatPHP(summary.subtotal) : "-"}</span></div>
              <div className="flex justify-between"><span className="text-muted-foreground">Discount</span><span className="tabular-nums text-amber-400">−{formatPHP(parseFloat(discountValue) || 0)}</span></div>
              <div className="flex justify-between border-t border-border pt-1 font-medium"><span>New total</span><span className="tabular-nums text-foreground">{summary ? formatPHP(Math.max(0, Number(summary.subtotal) - (parseFloat(discountValue) || 0))) : "-"}</span></div>
            </div>
            <div>
              <Label>Discount amount (₱)</Label>
              <Input type="number" min="0" step="0.01" value={discountValue} onChange={(e) => setDiscountValue(e.target.value)} placeholder="0.00" className="bg-input border-border" />
              <p className="text-xs text-muted-foreground mt-1">A fixed peso amount off the total. Set to 0 to remove the discount.</p>
            </div>
            <Button className="w-full bg-primary text-primary-foreground" onClick={handleSaveDiscount} disabled={setDiscountMutation.isPending}>
              {setDiscountMutation.isPending ? "Saving..." : "Save Discount"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Deposit Dialog — where this payment was banked + admin verification */}
      <Dialog open={!!depositing} onOpenChange={(o) => { if (!o) setDepositing(null); }}>
        <DialogContent className="max-w-md bg-card border-border">
          <DialogHeader><DialogTitle className="text-foreground">Payment Deposit</DialogTitle></DialogHeader>
          {depositingLive && (
            <div className="space-y-4">
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">Payment</span>
                <span className="font-medium text-foreground">{formatPHP(depositingLive.amount)} · {new Date(depositingLive.paymentDate).toLocaleDateString()}</span>
              </div>

              {/* Admin verification banner (admins act; others see the status). */}
              <div className="rounded-md border border-border p-3">
                <div className="flex items-center justify-between">
                  <span className="text-sm text-muted-foreground">Verification</span>
                  {depositBadge(depositingLive.depositStatus)}
                </div>
                {depositingLive.depositApproved && depositingLive.depositApprovedByName && (
                  <p className="mt-1 text-[11px] text-muted-foreground">Verified by {depositingLive.depositApprovedByName}</p>
                )}
                {isAdmin && (
                  <div className="mt-2 flex gap-2">
                    {!depositingLive.depositApproved ? (
                      <Button size="sm" className="bg-green-600 text-white hover:bg-green-700" disabled={!depositingLive.deposited || setDepositApprovalMutation.isPending} onClick={() => setDepositApprovalMutation.mutate({ paymentId: depositingLive.id, approved: true })} title={!depositingLive.deposited ? "Mark it deposited first" : "Verify the deposit"}>
                        <Check className="h-4 w-4 mr-1" /> Verify deposit
                      </Button>
                    ) : (
                      <Button size="sm" variant="outline" className="border-border text-red-400" disabled={setDepositApprovalMutation.isPending} onClick={() => setDepositApprovalMutation.mutate({ paymentId: depositingLive.id, approved: false })}>
                        <X className="h-4 w-4 mr-1" /> Un-verify
                      </Button>
                    )}
                  </div>
                )}
              </div>

              <label className="flex items-center gap-2 text-sm text-foreground">
                <input type="checkbox" checked={depDeposited} onChange={(e) => setDepDeposited(e.target.checked)} className="h-4 w-4" />
                This payment has been deposited
              </label>
              <div>
                <Label>Deposited to (bank account) {depDeposited ? "*" : ""}</Label>
                <select value={depAccount} onChange={(e) => setDepAccount(e.target.value)} className="w-full rounded-md border border-border bg-input px-3 py-2 text-sm text-foreground">
                  <option value="">Select account…</option>
                  {depositAccounts?.map((o: any) => <option key={o.id} value={o.value}>{o.value}</option>)}
                </select>
                {(!depositAccounts || depositAccounts.length === 0) && (
                  <p className="mt-1 text-[11px] text-amber-400">No deposit accounts yet — add them in Settings → Deposit Accounts.</p>
                )}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div><Label>Deposit date</Label><Input type="date" value={depDate} onChange={(e) => setDepDate(e.target.value)} className="bg-input border-border" /></div>
                <div><Label>Slip / reference</Label><Input value={depReference} onChange={(e) => setDepReference(e.target.value)} className="bg-input border-border" placeholder="Deposit slip #" /></div>
              </div>
              <div>
                <Label>Notes</Label>
                <Input value={depNotes} onChange={(e) => setDepNotes(e.target.value)} className="bg-input border-border" placeholder="Optional" />
              </div>
              <p className="text-[11px] text-muted-foreground">Saving any change re-sets the admin verification — it must be verified again.</p>
              <Button className="w-full bg-primary text-primary-foreground" onClick={handleSaveDeposit} disabled={setDepositMutation.isPending}>
                {setDepositMutation.isPending ? "Saving..." : "Save Deposit"}
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Project Billing Dialog */}
      <Dialog open={isBillingOpen} onOpenChange={setIsBillingOpen}>
        <DialogContent className="max-w-2xl bg-card border-border max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-foreground flex items-center gap-2">
              Project Billing
              {billing?.billingNumber && <span className="font-mono text-xs text-muted-foreground">{billing.billingNumber}</span>}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <p className="text-xs text-muted-foreground">
              Starts from the project's contract amount. Add items from inventory (they carry a unit price) or add a manual line.
              Set the quantity — the total is what the client is billed. Inventory-linked lines also move stock when you save:
              adding or raising a quantity deducts it, and lowering or removing a line returns it to stock. To fix a measured
              extra (e.g. wire), just change its quantity — the preview before Save shows exactly what changes.
            </p>

            {/* Column labels */}
            <div className="hidden sm:flex items-center gap-2 px-1 text-[10px] uppercase tracking-wide text-muted-foreground">
              <span className="flex-1">Item / Description</span>
              <span className="w-16 text-center">Qty</span>
              <span className="w-28 text-right">Unit Price</span>
              <span className="w-28 text-right">Line Total</span>
              <span className="w-8"></span>
            </div>

            {billRows.map((row, i) => (
              <div key={i} className="flex items-start gap-2">
                <div className="min-w-0 flex-1">
                  <Input
                    value={row.description}
                    onChange={(e) => setBillRows(billRows.map((r, j) => (j === i ? { ...r, description: e.target.value } : r)))}
                    placeholder="Item / description"
                    className="bg-input border-border"
                  />
                  {(row.sku || row.inventoryItemId) && (
                    <span className="text-[10px] text-muted-foreground">{row.sku}{row.inventoryItemId ? " · from inventory" : ""}</span>
                  )}
                </div>
                <Input
                  type="number" min="1" step="1" value={row.quantity}
                  onChange={(e) => setBillRows(billRows.map((r, j) => (j === i ? { ...r, quantity: e.target.value } : r)))}
                  className="w-16 shrink-0 bg-input border-border text-center" title="Quantity"
                />
                <Input
                  type="number" min="0" step="0.01" value={row.unitPrice}
                  onChange={(e) => setBillRows(billRows.map((r, j) => (j === i ? { ...r, unitPrice: e.target.value } : r)))}
                  placeholder="0.00" className="w-28 shrink-0 bg-input border-border text-right" title="Unit price"
                />
                <div className="w-28 shrink-0 pt-2 text-right text-sm font-medium tabular-nums text-foreground">{formatPHP(rowTotal(row))}</div>
                <Button
                  type="button" variant="ghost" size="sm"
                  className="w-8 shrink-0 px-0 text-muted-foreground hover:text-red-400"
                  onClick={() => setBillRows(billRows.filter((_, j) => j !== i))}
                  disabled={billRows.length === 1} title="Remove entry"
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            ))}

            <div className="flex items-center justify-between">
              <div className="flex gap-2">
                <Popover open={itemPickerOpen} onOpenChange={setItemPickerOpen}>
                  <PopoverTrigger asChild>
                    <Button type="button" variant="outline" size="sm" className="border-border">
                      <Package className="h-4 w-4 mr-1" /> Add from inventory
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="w-[360px] p-0 bg-card border-border" align="start">
                    <Command className="bg-card">
                      <CommandInput placeholder="Search item by name, SKU, category..." className="text-foreground" />
                      <CommandList>
                        <CommandEmpty className="text-muted-foreground p-4 text-sm">No items found.</CommandEmpty>
                        <CommandGroup>
                          {inventoryList?.map((item: any) => (
                            <CommandItem
                              key={item.id}
                              value={`${item.name} ${item.sku} ${item.category}`}
                              onSelect={() => addInventoryRow(item)}
                              className="text-foreground"
                            >
                              <div className="flex w-full flex-col">
                                <span className="font-medium">{item.name}</span>
                                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                                  <span>{item.sku} • {item.category}</span>
                                  {item.sellingPrice != null && <span className="ml-auto">₱{Number(item.sellingPrice).toLocaleString()}</span>}
                                </div>
                              </div>
                            </CommandItem>
                          ))}
                        </CommandGroup>
                      </CommandList>
                    </Command>
                  </PopoverContent>
                </Popover>
                <Button type="button" variant="outline" size="sm" className="border-border" onClick={() => setBillRows([...billRows, emptyBillRow()])}>
                  <Plus className="h-4 w-4 mr-1" /> Add manual
                </Button>
                {project?.quotationId && (
                  <Button type="button" variant="outline" size="sm" className="border-border" onClick={pullQuotation}>
                    <FileText className="h-4 w-4 mr-1" /> Pull from quotation
                  </Button>
                )}
              </div>
              <div className="text-right">
                <span className="text-xs text-muted-foreground mr-2">Total Billed</span>
                <span className="text-lg font-bold text-foreground tabular-nums">{formatPHP(billTotal)}</span>
              </div>
            </div>

            <div>
              <Label className="text-xs">Notes</Label>
              <Textarea value={billNotes} onChange={(e) => setBillNotes(e.target.value)} placeholder="Optional notes shown on the billing..." className="bg-input border-border" />
            </div>

            {(billingPreview.stockChanges.length > 0 || (billingPreview.hasBilling && billingPreview.totalDelta !== 0)) && (
              <div className="rounded-md border border-border bg-muted/20 p-3 text-sm space-y-2">
                <p className="text-xs font-medium text-muted-foreground">When you save, this will happen:</p>
                {billingPreview.stockChanges.length > 0 && (
                  <ul className="space-y-0.5">
                    {billingPreview.stockChanges.map((c, i) => (
                      <li key={i} className={c.delta < 0 ? "text-green-400" : "text-orange-400"}>
                        {c.delta < 0 ? `↩ Return ${-c.delta} ${c.name} to stock` : `↗ Deduct ${c.delta} more ${c.name} from stock`}
                      </li>
                    ))}
                  </ul>
                )}
                {billingPreview.hasBilling && billingPreview.totalDelta !== 0 && (
                  <p className="text-foreground">
                    Customer total: {formatPHP(billingPreview.oldTotal)} → <span className="font-semibold">{formatPHP(billingPreview.newTotal)}</span>{" "}
                    <span className={billingPreview.totalDelta < 0 ? "text-green-400" : "text-orange-400"}>
                      ({billingPreview.totalDelta < 0 ? "−" : "+"}{formatPHP(Math.abs(billingPreview.totalDelta))})
                    </span>
                  </p>
                )}
                <p className="text-[11px] text-muted-foreground">Stock and the customer’s charge update together — check these numbers before saving.</p>
              </div>
            )}

            <div className="flex flex-wrap gap-2 pt-3 border-t border-border">
              <Button className="bg-primary text-primary-foreground" onClick={handleSaveBilling} disabled={saveBillingMutation.isPending}>
                {saveBillingMutation.isPending ? "Saving..." : billing ? "Update Billing" : "Save Billing"}
              </Button>
              <Button variant="outline" className="border-border" disabled={!billing} title={billing ? "Open printable billing" : "Save the billing first"} onClick={() => window.open(`/api/projects/${projectId}/billing/pdf`, "_blank")}>
                <FileText className="h-4 w-4 mr-1" /> Print Billing
              </Button>
              <Button variant="outline" className="border-border" title="Statement of account (charges + payments + balance)" onClick={() => window.open(`/api/projects/${projectId}/soa/pdf`, "_blank")}>
                <FileText className="h-4 w-4 mr-1" /> Statement of Account
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function NetMeteringPaymentsSection({ projectId }: { projectId: number }) {
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState("");
  const utils = trpc.useUtils();

  const { data: nmRecord } = trpc.netMetering.getByProjectId.useQuery({ projectId });
  const { data: payments } = trpc.netMeteringPayments.list.useQuery({ projectId });
  const { data: paymentMethods } = trpc.config.getOptions.useQuery({ category: "payment_method" });

  // --- Billing (what the client owes for the net metering processing) ---
  type BillRow = { description: string; amount: string };
  const [billRows, setBillRows] = useState<BillRow[]>([{ description: "", amount: "" }]);
  const [billNotes, setBillNotes] = useState("");
  const { data: billing } = trpc.netMeteringBillings.get.useQuery(
    { netMeteringId: nmRecord?.id ?? 0 },
    { enabled: !!nmRecord?.id }
  );

  // Load the saved billing into the editor once it arrives.
  useEffect(() => {
    if (billing) {
      setBillRows(
        (billing.items ?? []).length
          ? billing.items.map((it: any) => ({ description: it.description ?? "", amount: String(it.amount ?? "") }))
          : [{ description: "", amount: "" }]
      );
      setBillNotes(billing.notes ?? "");
    }
  }, [billing]);

  const saveBillingMutation = trpc.netMeteringBillings.save.useMutation({
    onSuccess: (data: any) => {
      toast.success(`Billing ${data.billingNumber} saved`);
      utils.netMeteringBillings.get.invalidate({ netMeteringId: nmRecord?.id ?? 0 });
    },
    onError: (err: any) => toast.error(err.message),
  });

  const billTotal = billRows.reduce((sum, r) => sum + (parseFloat(r.amount) || 0), 0);

  const handleSaveBilling = () => {
    if (!nmRecord) { toast.error("No net metering record found. Create one first."); return; }
    const items = billRows
      .filter(r => r.description.trim() && parseFloat(r.amount) >= 0 && r.amount !== "")
      .map(r => ({ description: r.description.trim(), amount: parseFloat(r.amount) }));
    if (items.length === 0) { toast.error("Add at least one entry with a description and amount"); return; }
    saveBillingMutation.mutate({ netMeteringId: nmRecord.id, projectId, items, notes: billNotes || undefined });
  };

  const addMutation = trpc.netMeteringPayments.add.useMutation({
    onSuccess: () => {
      toast.success("Net metering payment recorded");
      setIsAddOpen(false);
      setPaymentMethod("");
      utils.netMeteringPayments.list.invalidate({ projectId });
      utils.netMeteringPayments.centralList.invalidate();
    },
    onError: (err: any) => toast.error(err.message),
  });
  const deleteMutation = trpc.netMeteringPayments.delete.useMutation({
    onSuccess: () => {
      toast.success("Payment deleted");
      utils.netMeteringPayments.list.invalidate({ projectId });
      utils.netMeteringPayments.centralList.invalidate();
    },
    onError: (err: any) => toast.error(err.message),
  });
  const nmAckMutationRaw = trpc.acknowledgements.createForNetMeteringPayment.useMutation({
    onError: (err: any) => toast.error(err.message),
  });
  const handleNmAck = async (paymentId: number) => {
    const printWindow = window.open('about:blank', '_blank');
    try {
      const data = await nmAckMutationRaw.mutateAsync({ paymentId });
      toast.success(`Acknowledgement Receipt ${data.receiptNumber} generated`);
      if (printWindow && data.id) {
        printWindow.location.href = `/api/acknowledgement-receipts/${data.id}/print`;
      }
    } catch {
      if (printWindow) printWindow.close();
    }
  };

  const handleAdd = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    if (!nmRecord) { toast.error("No net metering record found. Create one first."); return; }
    addMutation.mutate({
      projectId,
      netMeteringId: nmRecord.id,
      paymentDate: fd.get("paymentDate") as string,
      amount: fd.get("amount") as string,
      paymentMethod: paymentMethod || undefined,
      paymentReference: (fd.get("paymentReference") as string) || undefined,
      notes: (fd.get("notes") as string) || undefined,
    });
  };

  const totalPaid = payments?.reduce((sum: number, p: any) => sum + Number(p.amount), 0) || 0;

  return (
    <div className="space-y-4">
      {/* Summary */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <Card className="bg-card border-border">
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Total Billed</p>
            <p className="text-xl font-bold text-foreground">{formatPHP(billing?.total ?? 0)}</p>
          </CardContent>
        </Card>
        <Card className="bg-card border-border">
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Total NM Payments</p>
            <p className="text-xl font-bold text-green-400">{formatPHP(totalPaid)}</p>
          </CardContent>
        </Card>
        <Card className="bg-card border-border">
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Balance</p>
            <p className="text-xl font-bold text-red-400">{formatPHP(Number(billing?.total ?? 0) - totalPaid)}</p>
          </CardContent>
        </Card>
        <Card className="bg-card border-border">
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Payment Count</p>
            <p className="text-xl font-bold text-foreground">{payments?.length || 0}</p>
          </CardContent>
        </Card>
      </div>

      {/* Billing — what the client owes for the net metering processing */}
      <Card className="bg-card border-border">
        <CardHeader className="pb-2">
          <div className="flex items-center justify-between">
            <CardTitle className="text-foreground text-lg flex items-center gap-2">
              <FileText className="h-5 w-5 text-blue-400" /> NetMetering Process Billing
              {billing?.billingNumber && (
                <span className="font-mono text-xs text-muted-foreground">{billing.billingNumber}</span>
              )}
            </CardTitle>
            <Button
              size="sm"
              variant="outline"
              className="border-border"
              disabled={!billing}
              title={billing ? "Open printable billing" : "Save the billing first"}
              onClick={() => nmRecord && window.open(`/api/net-metering/${nmRecord.id}/billing/pdf`, "_blank")}
            >
              <FileText className="h-4 w-4 mr-1" /> Print / PDF
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          {!nmRecord ? (
            <p className="text-muted-foreground text-sm py-2">No net metering record for this project yet — create one first.</p>
          ) : (
            <>
              {billRows.map((row, i) => (
                <div key={i} className="flex items-center gap-2">
                  <Input
                    value={row.description}
                    onChange={(e) => setBillRows(billRows.map((r, j) => (j === i ? { ...r, description: e.target.value } : r)))}
                    placeholder="Description (e.g. LGU permit fee)"
                    className="min-w-0 flex-1 bg-input border-border"
                  />
                  <Input
                    type="number"
                    min="0"
                    step="0.01"
                    value={row.amount}
                    onChange={(e) => setBillRows(billRows.map((r, j) => (j === i ? { ...r, amount: e.target.value } : r)))}
                    placeholder="0.00"
                    className="w-32 shrink-0 bg-input border-border"
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="shrink-0 text-muted-foreground hover:text-red-400"
                    onClick={() => setBillRows(billRows.filter((_, j) => j !== i))}
                    disabled={billRows.length === 1}
                    title="Remove entry"
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              ))}

              <div className="flex items-center justify-between">
                <Button type="button" variant="outline" size="sm" className="border-border" onClick={() => setBillRows([...billRows, { description: "", amount: "" }])}>
                  <Plus className="h-4 w-4 mr-1" /> Add entry
                </Button>
                <div className="text-right">
                  <span className="text-xs text-muted-foreground mr-2">Total</span>
                  <span className="text-lg font-bold text-foreground tabular-nums">{formatPHP(billTotal)}</span>
                </div>
              </div>

              <div>
                <Label className="text-xs">Notes</Label>
                <Textarea value={billNotes} onChange={(e) => setBillNotes(e.target.value)} placeholder="Optional notes shown on the billing..." className="bg-input border-border" />
              </div>

              <Button className="bg-primary text-primary-foreground" onClick={handleSaveBilling} disabled={saveBillingMutation.isPending}>
                {saveBillingMutation.isPending ? "Saving..." : billing ? "Update Billing" : "Issue Billing"}
              </Button>
            </>
          )}
        </CardContent>
      </Card>

      {/* Payments List */}
      <Card className="bg-card border-border">
        <CardHeader className="pb-2">
          <div className="flex items-center justify-between">
            <CardTitle className="text-foreground text-lg flex items-center gap-2"><Zap className="h-5 w-5 text-yellow-400" /> Net Metering Payments</CardTitle>
            <Button onClick={() => setIsAddOpen(true)} size="sm" className="bg-primary text-primary-foreground">
              <Plus className="h-4 w-4 mr-1" /> Add Payment
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          {!payments?.length ? (
            <p className="text-muted-foreground text-sm py-4 text-center">No net metering payments recorded yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-muted-foreground">
                    <th className="text-left py-2 px-3">Date</th>
                    <th className="text-right py-2 px-3">Amount</th>
                    <th className="text-left py-2 px-3">Method</th>
                    <th className="text-left py-2 px-3">Reference</th>
                    <th className="text-left py-2 px-3">Description</th>
                    <th className="text-left py-2 px-3">Notes</th>
                    <th className="text-right py-2 px-3"></th>
                  </tr>
                </thead>
                <tbody>
                  {payments.map((p: any) => (
                    <tr key={p.id} className="border-b border-border/30 hover:bg-muted/10">
                      <td className="py-2 px-3 text-foreground">{new Date(p.paymentDate).toLocaleDateString()}</td>
                      <td className="py-2 px-3 text-right font-medium text-green-400">{formatPHP(p.amount)}</td>
                      <td className="py-2 px-3 text-foreground">{p.paymentMethod || "-"}</td>
                      <td className="py-2 px-3 text-foreground">{p.paymentReference || "-"}</td>
                      <td className="py-2 px-3 text-foreground">{p.description || "-"}</td>
                      <td className="py-2 px-3 text-muted-foreground">{p.notes || "-"}</td>
                      <td className="py-2 px-3 text-right flex items-center gap-1 justify-end">
                        <Button variant="ghost" size="sm" onClick={() => handleNmAck(p.id)} title="Generate Acknowledgement Receipt" className="text-blue-400 hover:text-blue-300 h-7 w-7 p-0">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                        </Button>
                        {p.lastAckId && (
                          <Button variant="ghost" size="sm" onClick={() => window.open(`/api/acknowledgement-receipts/${p.lastAckId}/print`, '_blank')} title="Re-print last receipt" className="text-green-400 hover:text-green-300 h-7 w-7 p-0">
                            <FileText className="h-3.5 w-3.5" />
                          </Button>
                        )}
                        <Button variant="ghost" size="sm" onClick={() => deleteMutation.mutate({ id: p.id })} className="text-red-400 hover:text-red-300 h-7 w-7 p-0">
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Add Payment Dialog */}
      <Dialog open={isAddOpen} onOpenChange={setIsAddOpen}>
        <DialogContent className="max-w-md bg-card border-border">
          <DialogHeader><DialogTitle className="text-foreground">Record Net Metering Payment</DialogTitle></DialogHeader>
          {!nmRecord ? (
            <p className="text-muted-foreground text-sm py-4 text-center">Please create a Net Metering record first before adding payments.</p>
          ) : (
            <form onSubmit={handleAdd} className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div><Label>Payment Date *</Label><Input name="paymentDate" type="date" required defaultValue={new Date().toISOString().split("T")[0]} className="bg-input border-border" /></div>
                <div><Label>Amount (PHP) *</Label><Input name="amount" type="number" step="0.01" min="0.01" required placeholder="0.00" className="bg-input border-border" /></div>
              </div>
              <div>
                <Label>Payment Method</Label>
                <Select value={paymentMethod} onValueChange={setPaymentMethod}>
                  <SelectTrigger className="bg-input border-border"><SelectValue placeholder="Select method..." /></SelectTrigger>
                  <SelectContent>
                    {paymentMethods?.map((m: any) => <SelectItem key={m.id} value={m.value}>{m.value}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div><Label>Reference</Label><Input name="paymentReference" className="bg-input border-border" placeholder="e.g. OR-001234" /></div>
              <div><Label>Notes</Label><Textarea name="notes" className="bg-input border-border" rows={2} placeholder="Optional remarks..." /></div>
              <Button type="submit" disabled={addMutation.isPending} className="w-full bg-primary text-primary-foreground">
                {addMutation.isPending ? "Recording..." : "Record Payment"}
              </Button>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

const NM_STATUSES = [
  { value: "plan_drawings", label: "Plan Drawings", color: "bg-slate-500/20 text-slate-300" },
  { value: "submitted_lgu", label: "Submitted to LGU", color: "bg-yellow-500/20 text-yellow-400" },
  { value: "submitted_fire", label: "Submitted to Fire Dept", color: "bg-orange-500/20 text-orange-400" },
  { value: "submitted_electric", label: "Submitted to Electric Co.", color: "bg-blue-500/20 text-blue-400" },
  { value: "approved", label: "Approved", color: "bg-emerald-500/20 text-emerald-400" },
  { value: "completed_energized", label: "Completed/Energized", color: "bg-green-500/20 text-green-400" },
];

function NetMeteringSection({ projectId, project }: { projectId: number; project: any }) {
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [isEditOpen, setIsEditOpen] = useState(false);
  const utils = trpc.useUtils();
  const { data: nmRecord } = trpc.netMetering.getByProjectId.useQuery({ projectId });
  const { data: setupTypes } = trpc.config.getOptions.useQuery({ category: "project_setup_type" });

  // Refresh the standalone Net Metering tab and the payments roll-up too —
  // otherwise a record created here sits behind a stale cache and looks like
  // it never appeared on those screens.
  const refreshNetMeteringViews = () => {
    utils.netMetering.getByProjectId.invalidate({ projectId });
    utils.netMetering.list.invalidate();
    utils.netMetering.stats.invalidate();
    utils.netMeteringPayments.centralList.invalidate();
  };

  const createMutation = trpc.netMetering.create.useMutation({
    onSuccess: () => { toast.success("Net metering record created"); setIsCreateOpen(false); refreshNetMeteringViews(); },
    onError: (err: any) => toast.error(err.message),
  });
  const updateMutation = trpc.netMetering.update.useMutation({
    onSuccess: () => { toast.success("Net metering updated"); setIsEditOpen(false); refreshNetMeteringViews(); },
    onError: (err: any) => toast.error(err.message),
  });

  const handleCreate = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    createMutation.mutate({
      projectId,
      clientName: project.customerName || fd.get("clientName") as string,
      projectName: project.name,
      address: project.address || (fd.get("address") as string) || undefined,
      sizeOfSetup: project.sizeOfSetup || (fd.get("sizeOfSetup") as string) || undefined,
      typeOfSetup: project.typeOfSetup || (fd.get("typeOfSetup") as string) || undefined,
      status: (fd.get("status") as string) || "plan_drawings",
      electricCompany: (fd.get("electricCompany") as string) || undefined,
      applicationNumber: (fd.get("applicationNumber") as string) || undefined,
      notes: (fd.get("notes") as string) || undefined,
      submittedDate: (fd.get("submittedDate") as string) || undefined,
    });
  };

  const handleEdit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!nmRecord) return;
    const fd = new FormData(e.currentTarget);
    updateMutation.mutate({
      id: nmRecord.id,
      clientName: fd.get("clientName") as string,
      projectName: (fd.get("projectName") as string) || undefined,
      address: (fd.get("address") as string) || undefined,
      sizeOfSetup: (fd.get("sizeOfSetup") as string) || undefined,
      typeOfSetup: (fd.get("typeOfSetup") as string) || undefined,
      status: (fd.get("status") as string) || undefined,
      electricCompany: (fd.get("electricCompany") as string) || undefined,
      applicationNumber: (fd.get("applicationNumber") as string) || undefined,
      notes: (fd.get("notes") as string) || undefined,
      submittedDate: (fd.get("submittedDate") as string) || undefined,
      approvedDate: (fd.get("approvedDate") as string) || undefined,
      completedDate: (fd.get("completedDate") as string) || undefined,
    });
  };

  const currentStatus = nmRecord ? NM_STATUSES.find(s => s.value === nmRecord.status) : null;
  const currentIdx = nmRecord ? NM_STATUSES.findIndex(s => s.value === nmRecord.status) : -1;

  if (!nmRecord) {
    return (
      <Card className="bg-card border-border">
        <CardContent className="p-8 text-center">
          <Zap className="h-12 w-12 mx-auto text-muted-foreground/30 mb-3" />
          <p className="text-muted-foreground mb-4">No net metering record for this project yet.</p>
          <Button onClick={() => setIsCreateOpen(true)} className="bg-primary text-primary-foreground">
            <Plus className="h-4 w-4 mr-2" /> Create Net Metering Record
          </Button>

          <Dialog open={isCreateOpen} onOpenChange={setIsCreateOpen}>
            <DialogContent className="max-w-lg bg-card border-border max-h-[85vh] overflow-y-auto">
              <DialogHeader><DialogTitle className="text-foreground">Create Net Metering Record</DialogTitle></DialogHeader>
              <form onSubmit={handleCreate} className="space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div><Label>Client Name *</Label><Input name="clientName" defaultValue={project.customerName || ""} required className="bg-input border-border" /></div>
                  <div><Label>Electric Company</Label><Input name="electricCompany" className="bg-input border-border" /></div>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <Label>Status</Label>
                    <select name="status" defaultValue="plan_drawings" className="w-full rounded-md border border-border bg-input px-3 py-2 text-sm text-foreground">
                      {NM_STATUSES.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}
                    </select>
                  </div>
                  <div><Label>Application Number</Label><Input name="applicationNumber" className="bg-input border-border" /></div>
                </div>
                <div><Label>Submitted Date</Label><Input name="submittedDate" type="date" className="bg-input border-border" /></div>
                <div><Label>Notes</Label><Textarea name="notes" className="bg-input border-border" rows={2} /></div>
                <Button type="submit" disabled={createMutation.isPending} className="w-full bg-primary text-primary-foreground">
                  {createMutation.isPending ? "Creating..." : "Create Record"}
                </Button>
              </form>
            </DialogContent>
          </Dialog>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      {/* Status Progress */}
      <Card className="bg-card border-border">
        <CardHeader className="pb-2">
          <div className="flex items-center justify-between">
            <CardTitle className="text-foreground text-lg flex items-center gap-2"><Zap className="h-5 w-5 text-yellow-400" /> Net Metering Status</CardTitle>
            <Button variant="outline" size="sm" onClick={() => setIsEditOpen(true)} className="border-border">Edit</Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {/* Visual stepper */}
          <div className="flex items-center justify-between relative">
            <div className="absolute top-4 left-0 right-0 h-0.5 bg-border mx-8" />
            <div className="absolute top-4 left-0 h-0.5 bg-primary mx-8 transition-all" style={{ width: `${(currentIdx / (NM_STATUSES.length - 1)) * (100 - 8)}%` }} />
            {NM_STATUSES.map((s, idx) => (
              <div key={s.value} className="flex flex-col items-center z-10 relative">
                <div className={`w-8 h-8 rounded-full flex items-center justify-center border-2 text-xs font-bold transition-all ${
                  idx < currentIdx ? "bg-primary border-primary text-primary-foreground"
                  : idx === currentIdx ? "bg-primary border-primary text-primary-foreground ring-4 ring-primary/20"
                  : "bg-muted border-border text-muted-foreground"
                }`}>
                  {idx < currentIdx ? "\u2713" : idx + 1}
                </div>
                <p className={`text-[10px] mt-1 text-center max-w-[70px] ${idx <= currentIdx ? "text-foreground" : "text-muted-foreground"}`}>{s.label}</p>
              </div>
            ))}
          </div>

          {/* Details */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 pt-4 border-t border-border">
            <div>
              <p className="text-xs text-muted-foreground">Current Status</p>
              <Badge className={`${currentStatus?.color || "bg-muted"} text-xs mt-1`}>{currentStatus?.label || nmRecord.status}</Badge>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Electric Company</p>
              <p className="text-foreground text-sm">{nmRecord.electricCompany || "-"}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Application #</p>
              <p className="text-foreground text-sm">{nmRecord.applicationNumber || "-"}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Submitted Date</p>
              <p className="text-foreground text-sm">{nmRecord.submittedDate ? new Date(nmRecord.submittedDate).toLocaleDateString() : "-"}</p>
            </div>
          </div>
          {nmRecord.notes && (
            <div className="pt-2">
              <p className="text-xs text-muted-foreground">Notes</p>
              <p className="text-foreground text-sm mt-1">{nmRecord.notes}</p>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Edit Dialog */}
      <Dialog open={isEditOpen} onOpenChange={setIsEditOpen}>
        <DialogContent className="max-w-lg bg-card border-border max-h-[85vh] overflow-y-auto">
          <DialogHeader><DialogTitle className="text-foreground">Edit Net Metering</DialogTitle></DialogHeader>
          <form onSubmit={handleEdit} className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div><Label>Client Name *</Label><Input name="clientName" defaultValue={nmRecord.clientName} required className="bg-input border-border" /></div>
              <div><Label>Project Name</Label><Input name="projectName" defaultValue={nmRecord.projectName || ""} className="bg-input border-border" /></div>
            </div>
            <div><Label>Address</Label><Input name="address" defaultValue={nmRecord.address || ""} className="bg-input border-border" /></div>
            <div className="grid grid-cols-2 gap-4">
              <div><Label>Size of Setup</Label><Input name="sizeOfSetup" defaultValue={nmRecord.sizeOfSetup || ""} className="bg-input border-border" /></div>
              <div>
                <Label>Type of Setup</Label>
                <select name="typeOfSetup" defaultValue={nmRecord.typeOfSetup || ""} className="w-full rounded-md border border-border bg-input px-3 py-2 text-sm text-foreground">
                  <option value="">-- Select --</option>
                  {setupTypes?.map((opt: any) => <option key={opt.id} value={opt.value}>{opt.value}</option>)}
                </select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label>Status</Label>
                <select name="status" defaultValue={nmRecord.status} className="w-full rounded-md border border-border bg-input px-3 py-2 text-sm text-foreground">
                  {NM_STATUSES.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}
                </select>
              </div>
              <div><Label>Electric Company</Label><Input name="electricCompany" defaultValue={nmRecord.electricCompany || ""} className="bg-input border-border" /></div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div><Label>Application Number</Label><Input name="applicationNumber" defaultValue={nmRecord.applicationNumber || ""} className="bg-input border-border" /></div>
              <div><Label>Submitted Date</Label><Input name="submittedDate" type="date" defaultValue={nmRecord.submittedDate ? new Date(nmRecord.submittedDate).toISOString().split("T")[0] : ""} className="bg-input border-border" /></div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div><Label>Approved Date</Label><Input name="approvedDate" type="date" defaultValue={nmRecord.approvedDate ? new Date(nmRecord.approvedDate).toISOString().split("T")[0] : ""} className="bg-input border-border" /></div>
              <div><Label>Completed Date</Label><Input name="completedDate" type="date" defaultValue={nmRecord.completedDate ? new Date(nmRecord.completedDate).toISOString().split("T")[0] : ""} className="bg-input border-border" /></div>
            </div>
            <div><Label>Notes</Label><Textarea name="notes" defaultValue={nmRecord.notes || ""} className="bg-input border-border" rows={2} /></div>
            <Button type="submit" disabled={updateMutation.isPending} className="w-full bg-primary text-primary-foreground">
              {updateMutation.isPending ? "Saving..." : "Save Changes"}
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function ReceiptHistorySection({ projectId }: { projectId: number }) {
  const { data: receipts, isLoading } = trpc.acknowledgements.getForProject.useQuery({ projectId });

  return (
    <div className="space-y-4">
      <Card className="bg-card border-border">
        <CardHeader className="pb-2">
          <CardTitle className="text-foreground text-lg flex items-center gap-2">
            <FileText className="h-5 w-5 text-blue-400" /> Receipt History
          </CardTitle>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <p className="text-muted-foreground text-sm py-4 text-center">Loading receipts...</p>
          ) : !receipts?.length ? (
            <p className="text-muted-foreground text-sm py-4 text-center">No receipts generated yet. Generate acknowledgement receipts from the Payments or NM Payments tabs.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-muted-foreground">
                    <th className="text-left py-2 px-3">Receipt #</th>
                    <th className="text-left py-2 px-3">Type</th>
                    <th className="text-left py-2 px-3">Customer</th>
                    <th className="text-right py-2 px-3">Amount</th>
                    <th className="text-left py-2 px-3">Payment Date</th>
                    <th className="text-left py-2 px-3">Issued</th>
                    <th className="text-right py-2 px-3">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {receipts.map((r: any) => (
                    <tr key={r.id} className="border-b border-border/30 hover:bg-muted/10">
                      <td className="py-2 px-3 text-foreground font-mono text-xs">{r.receiptNumber}</td>
                      <td className="py-2 px-3">
                        <Badge variant="outline" className={r.type === "project_payment" ? "border-green-500/50 text-green-400" : "border-blue-500/50 text-blue-400"}>
                          {r.type === "project_payment" ? "Project Payment" : "NM Payment"}
                        </Badge>
                      </td>
                      <td className="py-2 px-3 text-foreground">{r.customerName || "-"}</td>
                      <td className="py-2 px-3 text-right font-medium text-green-400">{formatPHP(r.amount)}</td>
                      <td className="py-2 px-3 text-foreground">{r.paymentDate ? new Date(r.paymentDate).toLocaleDateString() : "-"}</td>
                      <td className="py-2 px-3 text-muted-foreground text-xs">{new Date(r.createdAt).toLocaleDateString()}</td>
                      <td className="py-2 px-3 text-right">
                        <Button variant="ghost" size="sm" onClick={() => window.open(`/api/acknowledgement-receipts/${r.id}/print`, '_blank')} title="Print / View Receipt" className="text-blue-400 hover:text-blue-300 h-7 px-2">
                          <FileText className="h-3.5 w-3.5 mr-1" /> Print
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
