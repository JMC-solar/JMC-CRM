import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { trpc } from "@/lib/trpc";
import { Plus, Search, Edit, Trash2, Printer, Wallet, Wrench, Check, X } from "lucide-react";
import ContactCombobox, { ContactOption } from "@/components/ContactCombobox";
import { useState } from "react";
import { toast } from "sonner";
import { confirm } from "@/lib/confirm";
import { formatPHP } from "@/lib/utils";
import { useAuth } from "@/_core/hooks/useAuth";

type RequestType = "maintenance" | "repair" | "warranty";

const TYPE_LABEL: Record<RequestType, string> = {
  maintenance: "Maintenance Request",
  repair: "Repair Request",
  warranty: "Warranty Request",
};

const PAYMENT_METHODS = ["Cash", "GCash", "Check", "Online Transfer"] as const;

const WORK_STATUS: { value: string; label: string }[] = [
  { value: "pending", label: "Pending" },
  { value: "in_progress", label: "In Progress" },
  { value: "completed", label: "Completed" },
];

function workStatusBadge(status: string) {
  const map: Record<string, string> = {
    pending: "bg-amber-500/15 text-amber-500 border-amber-500/30",
    in_progress: "bg-blue-500/15 text-blue-400 border-blue-500/30",
    completed: "bg-green-500/15 text-green-400 border-green-500/30",
  };
  const label = WORK_STATUS.find((s) => s.value === status)?.label ?? status;
  return <Badge variant="outline" className={map[status] ?? ""}>{label}</Badge>;
}

function paymentBadge(status: string) {
  return status === "paid" ? (
    <Badge variant="outline" className="bg-green-500/15 text-green-400 border-green-500/30">Paid</Badge>
  ) : (
    <Badge variant="outline" className="bg-red-500/15 text-red-400 border-red-500/30">Unpaid</Badge>
  );
}

function depositBadge(status: string, account?: string | null) {
  if (status === "approved") return <Badge variant="outline" className="bg-green-500/15 text-green-400 border-green-500/30">✓ Verified{account ? ` → ${account}` : ""}</Badge>;
  if (status === "pending_approval") return <Badge variant="outline" className="bg-yellow-500/15 text-yellow-400 border-yellow-500/30">Awaiting verification{account ? ` → ${account}` : ""}</Badge>;
  if (status === "not_deposited") return <Badge variant="outline" className="bg-amber-500/15 text-amber-500 border-amber-500/30">Not deposited</Badge>;
  return null;
}

// ============ CREATE / EDIT DIALOG ============
function RequestFormDialog({
  requestType, open, onOpenChange, editing,
}: {
  requestType: RequestType;
  open: boolean;
  onOpenChange: (v: boolean) => void;
  editing: any | null;
}) {
  const utils = trpc.useUtils();
  const [contact, setContact] = useState<ContactOption | null>(null);
  const [address, setAddress] = useState("");
  const [nature, setNature] = useState("");
  const [amount, setAmount] = useState("0");
  const [workStatus, setWorkStatus] = useState("pending");
  const [notes, setNotes] = useState("");

  // Seed the form whenever it opens (edit = existing values, new = blanks).
  const [seededFor, setSeededFor] = useState<string | null>(null);
  const seedKey = open ? (editing ? `edit-${editing.id}` : "new") : null;
  if (seedKey && seedKey !== seededFor) {
    setSeededFor(seedKey);
    if (editing) {
      setContact({ id: editing.contactId, firstName: editing.customerName || `Customer #${editing.contactId}`, lastName: null, address: editing.address });
      setAddress(editing.address ?? "");
      setNature(editing.nature ?? "");
      setAmount(String(Number(editing.amount ?? 0)));
      setWorkStatus(editing.workStatus ?? "pending");
      setNotes(editing.notes ?? "");
    } else {
      setContact(null); setAddress(""); setNature(""); setAmount("0"); setWorkStatus("pending"); setNotes("");
    }
  }

  const onDone = (verb: string) => {
    utils.maintenanceRequests.list.invalidate();
    toast.success(`${TYPE_LABEL[requestType]} ${verb}`);
    onOpenChange(false);
  };
  const createMutation = trpc.maintenanceRequests.create.useMutation({
    onSuccess: () => onDone("created"),
    onError: (e) => toast.error(e.message),
  });
  const updateMutation = trpc.maintenanceRequests.update.useMutation({
    onSuccess: () => onDone("updated"),
    onError: (e) => toast.error(e.message),
  });
  const busy = createMutation.isPending || updateMutation.isPending;

  const submit = () => {
    if (!contact) { toast.error("Select a customer"); return; }
    if (!nature.trim()) { toast.error("Describe the nature of the request"); return; }
    const amt = parseFloat(amount) || 0;
    if (amt < 0) { toast.error("Amount cannot be negative"); return; }
    if (editing) {
      updateMutation.mutate({ id: editing.id, contactId: contact.id, address, nature, amount: amt, workStatus: workStatus as any, notes });
    } else {
      createMutation.mutate({ requestType, contactId: contact.id, address, nature, amount: amt, workStatus: workStatus as any, notes });
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="text-foreground">
            {editing ? `Edit ${editing.requestNumber}` : `New ${TYPE_LABEL[requestType]}`}
          </DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <div>
            <Label>Customer *</Label>
            <ContactCombobox
              value={contact}
              onChange={(c) => { setContact(c); if (c && !address.trim()) setAddress(c.address ?? ""); }}
              placeholder="Search and select customer..."
            />
          </div>
          <div>
            <Label>Address</Label>
            <Input value={address} onChange={(e) => setAddress(e.target.value)} className="bg-input border-border" placeholder="Pulled from the customer; edit if needed" />
          </div>
          <div>
            <Label>Nature of {requestType === "warranty" ? "Warranty" : "Repair"} Request *</Label>
            <Textarea value={nature} onChange={(e) => setNature(e.target.value)} className="bg-input border-border" rows={3} placeholder="Describe the work to be done..." />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <Label>Amount to Pay (₱)</Label>
              <Input type="number" min="0" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} className="bg-input border-border" />
              {requestType === "warranty" && <p className="text-xs text-muted-foreground mt-1">Leave as 0 if under warranty (free).</p>}
            </div>
            <div>
              <Label>Work Status</Label>
              <Select value={workStatus} onValueChange={setWorkStatus}>
                <SelectTrigger className="bg-input border-border"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {WORK_STATUS.map((s) => <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div>
            <Label>Notes</Label>
            <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} className="bg-input border-border" rows={2} placeholder="Optional remarks..." />
          </div>
          <Button onClick={submit} disabled={busy} className="w-full bg-primary text-primary-foreground">
            {busy ? "Saving..." : editing ? "Save Changes" : "Create Request"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ============ PAYMENT DIALOG ============
function PaymentDialog({ request, open, onOpenChange }: { request: any | null; open: boolean; onOpenChange: (v: boolean) => void }) {
  const utils = trpc.useUtils();
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";
  const { data: depositAccounts } = trpc.config.getOptions.useQuery({ category: "deposit_account" });
  const [paid, setPaid] = useState(false);
  const [method, setMethod] = useState<string>("Cash");
  const [date, setDate] = useState("");
  const [reference, setReference] = useState("");
  const [deposited, setDeposited] = useState(false);
  const [depositAccount, setDepositAccount] = useState("");
  const [depositDate, setDepositDate] = useState("");
  const [depositReference, setDepositReference] = useState("");

  const today = () => new Date().toISOString().slice(0, 10);
  const [seededFor, setSeededFor] = useState<number | null>(null);
  if (open && request && seededFor !== request.id) {
    setSeededFor(request.id);
    // Reflect the request's CURRENT state so nothing changes unless you change it.
    setPaid(request.paymentStatus === "paid");
    setMethod(request.paymentMethod || "Cash");
    setDate(request.paymentDate ? new Date(request.paymentDate).toISOString().slice(0, 10) : today());
    setReference(request.paymentReference ?? "");
    setDeposited(!!request.deposited);
    setDepositAccount(request.depositAccount ?? "");
    setDepositDate(request.depositDate ? new Date(request.depositDate).toISOString().slice(0, 10) : today());
    setDepositReference(request.depositReference ?? "");
  }
  if (!open && seededFor !== null) setSeededFor(null);

  const mutation = trpc.maintenanceRequests.setPayment.useMutation({
    onSuccess: () => {
      utils.maintenanceRequests.list.invalidate();
      toast.success(paid ? "Payment saved" : "Marked as unpaid");
      onOpenChange(false);
    },
    onError: (e) => toast.error(e.message),
  });
  const approvalMutation = trpc.maintenanceRequests.setDepositApproval.useMutation({
    onSuccess: (_d, vars) => {
      utils.maintenanceRequests.list.invalidate();
      toast.success(vars.approved ? "Deposit verified" : "Verification removed");
    },
    onError: (e) => toast.error(e.message),
  });

  const submit = () => {
    if (!request) return;
    if (paid && deposited && !depositAccount) { toast.error("Choose which account it was deposited to"); return; }
    mutation.mutate({
      id: request.id,
      paid,
      paymentMethod: paid ? (method as any) : undefined,
      paymentDate: paid ? date : undefined,
      paymentReference: paid ? reference : undefined,
      deposited: paid ? deposited : false,
      depositAccount: paid && deposited ? depositAccount : undefined,
      depositDate: paid && deposited ? depositDate : undefined,
      depositReference: paid && deposited ? depositReference : undefined,
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="text-foreground">Payment — {request?.requestNumber}</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <div className="rounded-md border border-border p-3 text-sm">
            <div className="flex justify-between"><span className="text-muted-foreground">Amount to pay</span><span className="font-bold tabular-nums text-foreground">{formatPHP(request?.amount)}</span></div>
          </div>
          <div>
            <Label>Payment status</Label>
            <Select value={paid ? "paid" : "unpaid"} onValueChange={(v) => setPaid(v === "paid")}>
              <SelectTrigger className="bg-input border-border"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="paid">Paid</SelectItem>
                <SelectItem value="unpaid">Unpaid</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {paid && (
            <>
              <div>
                <Label>How did the customer pay? *</Label>
                <Select value={method} onValueChange={setMethod}>
                  <SelectTrigger className="bg-input border-border"><SelectValue placeholder="Select method..." /></SelectTrigger>
                  <SelectContent>
                    {PAYMENT_METHODS.map((m) => <SelectItem key={m} value={m}>{m}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div><Label>Payment Date</Label><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="bg-input border-border" /></div>
              <div><Label>Reference (Check #, GCash ref, etc.)</Label><Input value={reference} onChange={(e) => setReference(e.target.value)} className="bg-input border-border" placeholder="Optional" /></div>

              {/* Deposit tracking */}
              <div className="border-t border-border pt-4">
                <Label>Deposited to bank?</Label>
                <Select value={deposited ? "yes" : "no"} onValueChange={(v) => setDeposited(v === "yes")}>
                  <SelectTrigger className="bg-input border-border"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="no">Not yet deposited</SelectItem>
                    <SelectItem value="yes">Deposited</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              {deposited && (
                <>
                  <div>
                    <Label>Deposited to account *</Label>
                    <Select value={depositAccount} onValueChange={setDepositAccount}>
                      <SelectTrigger className="bg-input border-border"><SelectValue placeholder="Select account..." /></SelectTrigger>
                      <SelectContent>
                        {(depositAccounts ?? []).map((a: any) => <SelectItem key={a.id} value={a.value}>{a.value}</SelectItem>)}
                      </SelectContent>
                    </Select>
                    {(!depositAccounts || depositAccounts.length === 0) && (
                      <p className="text-xs text-amber-500 mt-1">No bank accounts set up yet. Add them in Settings → Deposit Accounts.</p>
                    )}
                  </div>
                  <div><Label>Deposit Date</Label><Input type="date" value={depositDate} onChange={(e) => setDepositDate(e.target.value)} className="bg-input border-border" /></div>
                  <div><Label>Deposit Slip / Reference</Label><Input value={depositReference} onChange={(e) => setDepositReference(e.target.value)} className="bg-input border-border" placeholder="Optional" /></div>
                </>
              )}

              {/* Admin verification of the recorded deposit (acts on the saved record). */}
              {request?.deposited && (
                <div className="rounded-md border border-border p-3">
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-muted-foreground">Admin verification</span>
                    {depositBadge(request.depositApproved ? "approved" : "pending_approval", request.depositAccount)}
                  </div>
                  {request.depositApproved && request.depositApprovedByName && (
                    <p className="mt-1 text-[11px] text-muted-foreground">Verified by {request.depositApprovedByName}</p>
                  )}
                  {isAdmin ? (
                    <div className="mt-2">
                      {!request.depositApproved ? (
                        <Button size="sm" className="bg-green-600 text-white hover:bg-green-700" disabled={approvalMutation.isPending} onClick={() => approvalMutation.mutate({ id: request.id, approved: true })}>
                          <Check className="h-4 w-4 mr-1" /> Verify deposit
                        </Button>
                      ) : (
                        <Button size="sm" variant="outline" className="border-border text-red-400" disabled={approvalMutation.isPending} onClick={() => approvalMutation.mutate({ id: request.id, approved: false })}>
                          <X className="h-4 w-4 mr-1" /> Un-verify
                        </Button>
                      )}
                    </div>
                  ) : (
                    !request.depositApproved && <p className="mt-2 text-[11px] text-muted-foreground">Waiting for an admin to verify this deposit.</p>
                  )}
                </div>
              )}
            </>
          )}
          <Button onClick={submit} disabled={mutation.isPending} className="w-full bg-primary text-primary-foreground">
            {mutation.isPending ? "Saving..." : "Save"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ============ ONE REQUEST TYPE PANEL ============
function RequestPanel({ requestType }: { requestType: RequestType }) {
  const [search, setSearch] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<any | null>(null);
  const [payFor, setPayFor] = useState<any | null>(null);
  const [payOpen, setPayOpen] = useState(false);

  const { data: rows, isLoading } = trpc.maintenanceRequests.list.useQuery({ requestType, search: search || undefined });
  const utils = trpc.useUtils();
  const deleteMutation = trpc.maintenanceRequests.delete.useMutation({
    onSuccess: () => { utils.maintenanceRequests.list.invalidate(); toast.success("Request deleted"); },
    onError: (e) => toast.error(e.message),
  });

  const list = rows ?? [];
  const totalAmount = list.reduce((s, r: any) => s + Number(r.amount || 0), 0);
  const unpaid = list.filter((r: any) => r.paymentStatus !== "paid");
  const unpaidAmount = unpaid.reduce((s, r: any) => s + Number(r.amount || 0), 0);

  const openNew = () => { setEditing(null); setFormOpen(true); };
  const openEdit = (r: any) => { setEditing(r); setFormOpen(true); };
  const openPay = (r: any) => { setPayFor(r); setPayOpen(true); };
  const print = (r: any) => {
    const w = window.open("about:blank", "_blank");
    if (w) w.location.href = `/api/maintenance-requests/${r.id}/print`;
  };
  const del = async (r: any) => {
    if (await confirm(`Delete ${r.requestNumber} for ${r.customerName ?? "this customer"}? This cannot be undone.`)) {
      deleteMutation.mutate({ id: r.id });
    }
  };

  return (
    <div className="space-y-4">
      {/* Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card><CardContent className="p-4"><div className="text-sm text-muted-foreground">Total Requests</div><div className="text-2xl font-bold text-foreground mt-1">{list.length}</div></CardContent></Card>
        <Card><CardContent className="p-4"><div className="text-sm text-muted-foreground">Total Amount</div><div className="text-2xl font-bold text-foreground mt-1">{formatPHP(totalAmount)}</div></CardContent></Card>
        <Card><CardContent className="p-4"><div className="text-sm text-muted-foreground">Unpaid</div><div className="text-2xl font-bold text-red-400 mt-1">{formatPHP(unpaidAmount)}</div><div className="text-xs text-muted-foreground mt-0.5">{unpaid.length} request(s)</div></CardContent></Card>
      </div>

      {/* Toolbar */}
      <div className="flex flex-col sm:flex-row gap-3 sm:items-center sm:justify-between">
        <div className="relative flex-1 max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input placeholder="Search by customer, number, or nature..." value={search} onChange={(e) => setSearch(e.target.value)} className="pl-10 bg-input border-border" />
        </div>
        <Button onClick={openNew} className="bg-primary text-primary-foreground"><Plus className="h-4 w-4 mr-2" />New {TYPE_LABEL[requestType]}</Button>
      </div>

      {/* Table */}
      <Card>
        <CardContent className="p-0 overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b border-border">
                <th className="text-left p-3 text-sm font-medium text-muted-foreground">Request #</th>
                <th className="text-left p-3 text-sm font-medium text-muted-foreground">Customer</th>
                <th className="text-left p-3 text-sm font-medium text-muted-foreground">Nature</th>
                <th className="text-right p-3 text-sm font-medium text-muted-foreground">Amount</th>
                <th className="text-left p-3 text-sm font-medium text-muted-foreground">Work</th>
                <th className="text-left p-3 text-sm font-medium text-muted-foreground">Payment</th>
                <th className="text-right p-3 text-sm font-medium text-muted-foreground">Actions</th>
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                <tr><td colSpan={7} className="p-8 text-center text-muted-foreground">Loading…</td></tr>
              ) : list.length === 0 ? (
                <tr><td colSpan={7} className="p-8 text-center text-muted-foreground">No {TYPE_LABEL[requestType].toLowerCase()}s yet.</td></tr>
              ) : (
                list.map((r: any) => (
                  <tr key={r.id} className="border-b border-border/50 hover:bg-muted/30">
                    <td className="p-3 font-medium text-foreground whitespace-nowrap">{r.requestNumber}</td>
                    <td className="p-3 text-foreground">
                      <div className="font-medium">{r.customerName || `Customer #${r.contactId}`}</div>
                      {r.address && <div className="text-xs text-muted-foreground truncate max-w-[200px]">{r.address}</div>}
                    </td>
                    <td className="p-3 text-muted-foreground"><div className="truncate max-w-[260px]">{r.nature}</div></td>
                    <td className="p-3 text-right tabular-nums text-foreground">{formatPHP(r.amount)}</td>
                    <td className="p-3">{workStatusBadge(r.workStatus)}</td>
                    <td className="p-3">
                      <div className="flex flex-col items-start gap-1">
                        {paymentBadge(r.paymentStatus)}
                        {r.paymentStatus === "paid" && depositBadge(r.depositStatus, r.depositAccount)}
                      </div>
                    </td>
                    <td className="p-3">
                      <div className="flex items-center justify-end gap-1">
                        <Button variant="ghost" size="icon" title="Payment" onClick={() => openPay(r)}><Wallet className="h-4 w-4" /></Button>
                        <Button variant="ghost" size="icon" title="Bill / Print" onClick={() => print(r)}><Printer className="h-4 w-4" /></Button>
                        <Button variant="ghost" size="icon" title="Edit" onClick={() => openEdit(r)}><Edit className="h-4 w-4" /></Button>
                        <Button variant="ghost" size="icon" title="Delete" onClick={() => del(r)}><Trash2 className="h-4 w-4 text-red-400" /></Button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </CardContent>
      </Card>

      <RequestFormDialog requestType={requestType} open={formOpen} onOpenChange={setFormOpen} editing={editing} />
      <PaymentDialog request={payFor ? (list.find((r: any) => r.id === payFor.id) ?? payFor) : null} open={payOpen} onOpenChange={setPayOpen} />
    </div>
  );
}

export default function MaintenanceRequests() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-foreground flex items-center gap-2"><Wrench className="h-6 w-6" />Maintenance Requests</h1>
        <p className="mt-1 text-muted-foreground">Log maintenance, repair, and warranty requests — bill customers and track payments.</p>
      </div>

      <Tabs defaultValue="maintenance" className="w-full">
        <TabsList className="bg-muted/30 border border-border">
          <TabsTrigger value="maintenance">Maintenance Request</TabsTrigger>
          <TabsTrigger value="repair">Repair Request</TabsTrigger>
          <TabsTrigger value="warranty">Warranty Request</TabsTrigger>
        </TabsList>
        <TabsContent value="maintenance" className="mt-4"><RequestPanel requestType="maintenance" /></TabsContent>
        <TabsContent value="repair" className="mt-4"><RequestPanel requestType="repair" /></TabsContent>
        <TabsContent value="warranty" className="mt-4"><RequestPanel requestType="warranty" /></TabsContent>
      </Tabs>
    </div>
  );
}
