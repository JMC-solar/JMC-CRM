/**
 * Plain TS interfaces for the Firestore data layer, mechanically ported from
 * drizzle/schema.ts `$inferSelect` shapes (see that file for the MySQL source
 * of truth during the migration window). Conventions:
 *  - int ids stay `number`
 *  - decimal columns stay `string` (e.g. "1234.50")
 *  - timestamp columns stay `Date`
 *  - tinyint-as-flag int columns (vatEnabled, isActive, discountType flags) stay `number`
 *  - real drizzle `boolean()` columns stay `boolean`
 *  - json columns are typed as their array/object shape
 *  - nullable columns are `T | null`
 */

// ============ USERS ============
// NOTE: passwordPlain is intentionally omitted — plaintext passwords are not
// carried over into Firestore. See server/localAuth.ts.
export interface User {
  id: number;
  openId: string;
  username: string | null;
  passwordHash: string | null;
  resetToken: string | null;
  resetTokenExpiry: Date | null;
  totpSecret: string | null;
  totpEnabled: boolean;
  name: string | null;
  email: string | null;
  mobile: string | null;
  loginMethod: string | null;
  role: "admin" | "subadmin" | "purchaser" | "staff" | "sales_rep" | "auditor";
  status: "active" | "inactive";
  createdBy: number | null;
  createdAt: Date;
  updatedAt: Date;
  lastSignedIn: Date;
  /** Bumped to revoke every outstanding browser session token for this user at once. Absent = 0. */
  tokenVersion?: number;
  /** Same idea as tokenVersion but for MCP-issued bearer tokens — revoke agent credentials without logging out the browser. Absent = 0. */
  mcpTokenVersion?: number;
}

// ============ CRM: CONTACTS ============
export interface Contact {
  id: number;
  firstName: string;
  lastName: string | null;
  email: string | null;
  phone: string | null;
  company: string | null;
  position: string | null;
  address: string | null;
  city: string | null;
  notes: string | null;
  createdBy: number | null;
  createdAt: Date;
  updatedAt: Date;
}

// ============ CRM: ACCOUNTS ============
export interface Account {
  id: number;
  name: string;
  industry: string | null;
  phone: string | null;
  email: string | null;
  website: string | null;
  address: string | null;
  city: string | null;
  notes: string | null;
  createdBy: number | null;
  createdAt: Date;
  updatedAt: Date;
}

// ============ CRM: LEADS ============
export interface Lead {
  id: number;
  firstName: string;
  lastName: string | null;
  email: string | null;
  phone: string | null;
  company: string | null;
  source: string | null;
  status: "new" | "contacted" | "qualified" | "proposal" | "won" | "lost";
  systemSize: string | null;
  estimatedValue: string | null;
  notes: string | null;
  contactId: number | null;
  accountId: number | null;
  assignedTo: number | null;
  createdBy: number | null;
  createdAt: Date;
  updatedAt: Date;
}

// ============ CRM: OPPORTUNITIES ============
export interface Opportunity {
  id: number;
  title: string;
  status: "new" | "contacted" | "qualified" | "proposal" | "won" | "lost";
  value: string | null;
  systemSize: string | null;
  systemType: string | null;
  contactId: number | null;
  accountId: number | null;
  leadId: number | null;
  assignedTo: number | null;
  expectedCloseDate: Date | null;
  notes: string | null;
  createdBy: number | null;
  createdAt: Date;
  updatedAt: Date;
}

// ============ CRM: ACTIVITIES ============
export interface Activity {
  id: number;
  type: "call" | "email" | "meeting" | "site_visit" | "follow_up" | "note";
  subject: string;
  description: string | null;
  contactId: number | null;
  opportunityId: number | null;
  leadId: number | null;
  scheduledAt: Date | null;
  completedAt: Date | null;
  createdBy: number | null;
  createdAt: Date;
  updatedAt: Date;
}

// ============ INVENTORY: ITEMS ============
export interface InventoryItem {
  id: number;
  sku: string;
  name: string;
  description: string | null;
  category: "panels" | "inverters" | "batteries" | "accessories" | "mounting" | "cabling" | "breakers";
  brand: string | null;
  model: string | null;
  specs: string | null;
  unit: string | null;
  purchasePrice: string | null;
  sellingPrice: string | null;
  stockOnHand: number;
  stockReserved: number;
  // Change #2 — damaged items returned from a project land here, NOT in sellable
  // stockOnHand. A separate "Damaged / for-disposal" shelf. Absent = 0 (old items).
  stockDamaged?: number;
  reorderLevel: number | null;
  warehouseLocation: string | null;
  createdBy: number | null;
  createdAt: Date;
  updatedAt: Date;
}

// ============ INVENTORY: STOCK TRANSACTIONS ============
export interface StockTransaction {
  id: number;
  itemId: number;
  type: "stock_in" | "stock_out" | "adjustment" | "reserved" | "unreserved";
  quantity: number;
  reference: string | null;
  purpose: string | null;
  purposeOptionId: number | null;
  purposeRefId: number | null;
  purposeRefName: string | null;
  // Dedicated project link for "Project Use" stock-outs (Change #1 — project
  // traceability). Kept SEPARATE from the polymorphic purposeRefId so a release
  // can be traced to the exact project without ambiguity. A label only: it never
  // changes stock, price, billing or any total. Absent on all pre-existing rows
  // and on every non-"Project Use" transaction.
  projectId?: number | null;
  projectName?: string | null;
  // Change #2 — running return tallies kept ON a "Project Use" release row so a
  // return can be validated atomically (can't return more than was taken). These
  // count what has come back; they never change the release's taken `quantity`.
  // Absent = 0. Only meaningful on a "Project Use" stock_out (a release).
  returnedGood?: number;
  returnedDamaged?: number;
  // On a return's own stock_in row, the release it came back from.
  releaseId?: number | null;
  accountId: number | null;
  accountName: string | null;
  contactId: number | null;
  contactName: string | null;
  notes: string | null;
  createdBy: number | null;
  createdByName: string | null;
  createdAt: Date;
}

/**
 * Change #2 — one "return from a release" entry. A release (a "Project Use"
 * stock_out) can have many of these as items dribble back. Good quantity goes
 * back to sellable stock; damaged goes to the item's for-disposal count. Stored
 * as its own record so the taken/returned history is never destroyed.
 */
export interface ProjectReturn {
  id: number;
  releaseId: number;      // the originating stock_transactions row
  projectId: number;
  itemId: number;
  itemName: string | null;
  sku: string | null;
  goodQty: number;        // returned to sellable stock
  damagedQty: number;     // sent to for-disposal, never sellable
  notes: string | null;
  createdBy: number | null;
  createdByName: string | null;
  createdAt: Date;
}

// ============ INVENTORY: PURCHASE ORDERS ============
export interface PurchaseOrder {
  id: number;
  poNumber: string;
  supplier: string;
  supplierId: number | null;
  status: "draft" | "sent" | "received" | "cancelled";
  deliveryStatus: "not_delivered" | "partially_delivered" | "fully_delivered";
  paymentStatus: "unpaid" | "partially_paid" | "paid";
  // Currency this PO (and its payments) are denominated in. Absent = "PHP" for
  // records created before multi-currency. exchangeRate = value of 1 unit of
  // `currency` in PHP at order time (null/"1" for PHP), captured so the peso
  // equivalent stays fixed as market rates move.
  currency?: "PHP" | "USD" | "CNY";
  exchangeRate?: string | null;
  totalAmount: string | null;
  paidAmount: string | null;
  vatEnabled: number | null;
  vatRate: string | null;
  discountType: "none" | "percentage" | "fixed" | null;
  discountValue: string | null;
  notes: string | null;
  orderedAt: Date | null;
  receivedAt: Date | null;
  deliveredAt: Date | null;
  createdBy: number | null;
  createdByName: string | null;
  createdAt: Date;
  updatedAt: Date;
}

// ============ INVENTORY: PURCHASE ORDER ITEMS ============
export interface PurchaseOrderItem {
  id: number;
  purchaseOrderId: number;
  itemId: number;
  itemName: string | null;
  itemSku: string | null;
  description: string | null;
  unit: string | null;
  quantity: number;
  unitPrice: string | null;
  lineTotal: string | null;
  receivedQuantity: number | null;
  createdAt: Date;
}

// ============ INVENTORY: PO PAYMENTS ============
export interface PoPayment {
  id: number;
  purchaseOrderId: number;
  amount: string;
  // Currency of this payment; mirrors the PO's currency (absent = "PHP").
  currency?: "PHP" | "USD" | "CNY";
  paymentDate: Date;
  paymentMethod: string | null;
  reference: string | null;
  notes: string | null;
  createdBy: number | null;
  createdAt: Date;
}

// A sub-admin's request to edit or delete a PO payment; an admin approves it.
// (Admins edit/delete directly; this is the approval gate for everyone else.)
export interface PoPaymentRequest {
  id: number;
  purchaseOrderId: number;
  paymentId: number;
  type: "edit" | "delete";
  // Proposed new values for an "edit" (all null for a "delete").
  proposedAmount: string | null;
  proposedPaymentDate: Date | null;
  proposedPaymentMethod: string | null;
  proposedReference: string | null;
  proposedNotes: string | null;
  reason: string | null;
  status: "pending" | "approved" | "rejected";
  requestedBy: number | null;
  requestedByName: string | null;
  decidedBy: number | null;
  decidedByName: string | null;
  decidedAt: Date | null;
  rejectionReason: string | null;
  createdAt: Date;
  updatedAt: Date;
}

// A sub-admin's request to correct how much of a PO's items were received
// (fixing a wrong "Receive Delivery" — e.g. undo an accidental receipt by
// setting the quantity back down). An admin approves it; admins correct
// directly. Applying reconciles inventory by the delta per line.
export interface PoDeliveryRequestLine {
  poItemId: number;
  itemName: string | null;
  currentReceived: number;
  requestedReceived: number;
}
export interface PoDeliveryRequest {
  id: number;
  purchaseOrderId: number;
  poNumber: string | null;
  lines: PoDeliveryRequestLine[];
  reason: string | null;
  status: "pending" | "approved" | "rejected";
  requestedBy: number | null;
  requestedByName: string | null;
  decidedBy: number | null;
  decidedByName: string | null;
  decidedAt: Date | null;
  rejectionReason: string | null;
  createdAt: Date;
  updatedAt: Date;
}

// A proposed replacement set of a PO's line items (e.g. a supplier price change),
// submitted by a sub-admin when the PO is locked by a payment or delivery. Admins
// edit line items directly; this is the approval gate for everyone else.
export interface PoItemChangeRequestLine {
  itemId: number;
  itemName: string | null;
  itemSku: string | null;
  description: string | null;
  unit: string | null;
  quantity: number;
  unitPrice: string;
}
export interface PoItemChangeRequest {
  id: number;
  purchaseOrderId: number;
  poNumber: string | null;
  proposedItems: PoItemChangeRequestLine[]; // the full new line-item set
  proposedTotal: string;
  savePrices: boolean; // also update this supplier's saved prices on approval
  reason: string | null;
  status: "pending" | "approved" | "rejected";
  requestedBy: number | null;
  requestedByName: string | null;
  decidedBy: number | null;
  decidedByName: string | null;
  decidedAt: Date | null;
  rejectionReason: string | null;
  createdAt: Date;
  updatedAt: Date;
}

// ============ BOM: PACKAGES ============
export interface BomPackage {
  id: number;
  name: string;
  description: string | null;
  systemSize: string | null;
  systemType: string | null;
  totalCost: string | null;
  createdBy: number | null;
  createdAt: Date;
  updatedAt: Date;
}

// ============ BOM: PACKAGE ITEMS ============
export interface BomPackageItem {
  id: number;
  packageId: number;
  itemId: number;
  quantity: number;
  createdAt: Date;
}

// ============ QUOTATIONS ============
export interface Quotation {
  id: number;
  quoteNumber: string;
  version: number;
  title: string;
  status: "draft" | "pending_approval" | "approved" | "sent" | "accepted" | "rejected" | "expired";
  opportunityId: number | null;
  contactId: number | null;
  accountId: number | null;
  customerName: string | null;
  customerEmail: string | null;
  customerPhone: string | null;
  customerAddress: string | null;
  subtotal: string | null;
  discountPercent: string | null;
  discountManualAmount: string | null;
  discountAmount: string | null;
  vatEnabled: number;
  taxPercent: string | null;
  taxAmount: string | null;
  totalAmount: string | null;
  laborCost: string | null;
  installationFee: string | null;
  lastEditedBy: number | null;
  paymentTerms: string | null;
  warrantyTerms: string | null;
  validUntil: Date | null;
  notes: string | null;
  approvedBy: number | null;
  approvedAt: Date | null;
  createdBy: number | null;
  createdByName: string | null;
  createdAt: Date;
  updatedAt: Date;
}

// ============ QUOTATION LINE ITEMS ============
export interface QuotationItem {
  id: number;
  quotationId: number;
  itemId: number | null;
  itemType: "inventory" | "labor" | "custom";
  description: string;
  quantity: number;
  unitPrice: string;
  totalPrice: string;
  createdAt: Date;
}

// ============ SUPPLIERS ============
export interface Supplier {
  id: number;
  name: string;
  code: string | null;
  contactPerson: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  city: string | null;
  paymentTerms: string | null;
  notes: string | null;
  createdBy: number | null;
  createdAt: Date;
  updatedAt: Date;
}

// ============ CONFIGURABLE OPTIONS (Admin-managed dropdowns) ============
export interface ConfigOption {
  id: number;
  category: string;
  value: string;
  sortOrder: number | null;
  isActive: number;
  createdAt: Date;
}

// ============ AUDIT LOG ============
export interface AuditLog {
  id: number;
  userId: number | null;
  // Denormalized at write time (see server/firestore.ts#audit) since Firestore
  // has no server-side join to fetch it at read time the way MySQL did.
  userName: string | null;
  action: string;
  entity: string;
  entityId: number | null;
  details: string | null;
  createdAt: Date;
}

// ============ PROJECT MONITORING ============
// A snapshot of one inventory item currently deducted from stock for a project.
// The full list (materialsIssued) is the ledger of what this project has taken
// out of inventory — reconciliation compares it to the project's desired
// materials and moves stock by the difference, so re-saves never double-deduct.
export interface ProjectIssuedItem {
  itemId: number;
  itemName: string | null;
  sku: string | null;
  quantity: number;
}

export interface Project {
  id: number;
  name: string;
  description: string | null;
  sizeOfSetup: string | null;
  typeOfSetup: string | null;
  customerName: string | null;
  address: string | null;
  stage: "procurement" | "implementation" | "ongoing" | "completed";
  startDate: Date | null;
  targetCompletionDate: Date | null;
  completedDate: Date | null;
  opportunityId: number | null;
  quotationId: number | null;
  contactId: number | null;
  totalProjectAmount: string | null;
  // A fixed peso discount subtracted from the all-inclusive project price
  // (contract + linked quotation + billing). Absent/"0" = no discount.
  discount?: string | null;
  notes: string | null;
  // What this project has currently deducted from inventory. Absent = nothing yet.
  materialsIssued?: ProjectIssuedItem[];
  createdBy: number | null;
  createdAt: Date;
  updatedAt: Date;
}

// ============ PROJECT STATUS HISTORY ============
export interface ProjectStatusHistory {
  id: number;
  projectId: number;
  fromStage: string | null;
  toStage: string;
  notes: string | null;
  changedBy: number | null;
  changedByName: string | null;
  createdAt: Date;
}

// ============ NET METERING ============
export interface NetMetering {
  id: number;
  projectId: number | null;
  clientName: string;
  projectName: string | null;
  address: string | null;
  sizeOfSetup: string | null;
  typeOfSetup: string | null;
  status:
    | "plan_drawings"
    | "submitted_lgu"
    | "submitted_fire"
    | "submitted_electric"
    | "approved"
    | "completed_energized";
  electricCompany: string | null;
  applicationNumber: string | null;
  notes: string | null;
  submittedDate: Date | null;
  approvedDate: Date | null;
  completedDate: Date | null;
  createdBy: number | null;
  createdAt: Date;
  updatedAt: Date;
}

// ============ STOCK ADJUSTMENTS (Admin-only) ============
export interface StockAdjustment {
  id: number;
  itemId: number;
  previousQuantity: number;
  newQuantity: number;
  adjustmentQuantity: number;
  reason: string;
  status: "pending" | "approved" | "rejected";
  requestedBy: number | null;
  requestedByName: string | null;
  approvedBy: number | null;
  approvedByName: string | null;
  approvedAt: Date | null;
  notes: string | null;
  createdAt: Date;
  updatedAt: Date;
}

// ============ INVENTORY AUDIT LOG ============
export interface InventoryAuditLog {
  id: number;
  itemId: number;
  itemName: string | null;
  itemSku: string | null;
  transactionType: "stock_in" | "stock_out" | "transfer_in" | "transfer_out" | "adjustment" | "initial";
  quantity: number;
  previousStock: number;
  newStock: number;
  sourceLocation: string | null;
  destinationLocation: string | null;
  reference: string | null;
  purpose: string | null;
  notes: string | null;
  performedBy: number | null;
  performedByName: string | null;
  createdAt: Date;
}

// ============ SUPPLIER-ITEM PRICES ============
export interface SupplierItemPrice {
  id: number;
  supplierId: number;
  inventoryItemId: number;
  unitPrice: string;
  lastPurchaseOrderId: number | null;
  updatedBy: number | null;
  createdAt: Date;
  updatedAt: Date;
}

// ============ PROJECT PAYMENTS ============
export interface ProjectPayment {
  id: number;
  projectId: number;
  paymentDate: Date;
  amount: string;
  paymentMethod: string | null;
  paymentReference: string | null;
  notes: string | null;
  createdBy: number | null;
  createdByName: string | null;
  createdAt: Date;
  // Deposit tracking: which bank account this payment was banked into, claimed
  // by whoever recorded it, then verified by an admin. Absent = not recorded yet.
  // Any edit to the deposit clears the admin verification (must be re-checked).
  deposited?: boolean;
  depositAccount?: string | null;   // from the deposit_account config (same list as retail)
  depositDate?: Date | null;
  depositReference?: string | null; // deposit slip / reference number
  depositNotes?: string | null;
  depositRecordedBy?: number | null;
  depositRecordedByName?: string | null;
  depositApproved?: boolean;        // admin-verified the deposit is genuine
  depositApprovedBy?: number | null;
  depositApprovedByName?: string | null;
  depositApprovedAt?: Date | null;
}

// ============ NET METERING PAYMENTS ============
/**
 * One line on a project billing. Additions are usually inventory items (with
 * quantity × unit price), but a line can also be a free-text lump sum such as
 * the project contract amount. `amount` is always the line total.
 * Older records only have description + amount — read them via a normaliser
 * that fills quantity = 1 and unitPrice = amount.
 */
export interface ProjectBillingItem {
  description: string;
  inventoryItemId?: number | null;
  sku?: string | null;
  quantity?: number;
  unitPrice?: string;
  amount: string;
}

/**
 * The amount JMC bills a client for a project. One billing sheet per project,
 * seeded from the project's contract amount with additions added on top; the
 * total is the final amount due. Payments are tracked in project_payments.
 */
export interface ProjectBilling {
  id: number;
  projectId: number;
  billingNumber: string; // "PB-XXXXXX"
  items: ProjectBillingItem[];
  total: string;
  notes: string | null;
  createdBy: number | null;
  createdByName: string | null;
  createdAt: Date;
  updatedAt: Date;
}

/** One line on a net metering billing, e.g. "LGU permit fee" — ₱3,000. */
export interface NetMeteringBillingItem {
  description: string;
  amount: string;
}

/**
 * The amount JMC bills the client for processing a net metering application.
 * One billing sheet per net metering record; entries are added to it and the
 * total is what the client owes. Payments are tracked separately below.
 */
export interface NetMeteringBilling {
  id: number;
  netMeteringId: number;
  projectId: number | null;
  billingNumber: string; // "NMB-XXXXXX"
  items: NetMeteringBillingItem[];
  total: string;
  notes: string | null;
  createdBy: number | null;
  createdByName: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface NetMeteringPayment {
  id: number;
  projectId: number;
  netMeteringId: number;
  paymentDate: Date;
  amount: string;
  paymentMethod: string | null;
  paymentReference: string | null;
  notes: string | null;
  createdBy: number | null;
  createdByName: string | null;
  createdAt: Date;
}

// ============ DELIVERY RECEIPTS ============
export interface DeliveryReceipt {
  id: number;
  quotationId: number;
  receiptNumber: string;
  deliveryDate: Date;
  customerName: string | null;
  customerAddress: string | null;
  projectReference: string | null;
  notes: string | null;
  createdBy: number | null;
  createdByName: string | null;
  createdAt: Date;
}

// ============ ACKNOWLEDGEMENT RECEIPTS ============
export interface AcknowledgementReceipt {
  id: number;
  type: "quotation" | "project_payment" | "net_metering_payment";
  referenceId: number;
  receiptNumber: string;
  customerName: string | null;
  projectReference: string | null;
  amount: string | null;
  paymentDate: Date | null;
  paymentMethod: string | null;
  paymentReference: string | null;
  notes: string | null;
  createdBy: number | null;
  createdByName: string | null;
  createdAt: Date;
}

// Line item shape stored in specialQuotationTemplates.items / specialQuotations.items.
// Not enforced by a zod schema upstream — verified against client/src/pages/SpecialQuotationEdit.tsx
// (which always initializes every field to "" / "1" / "LOT", never omitting a key) and
// server/documentPdf.ts's generateSpecialQuotationHtml (which reads description/qty/unit/
// unitPrice/total/notes/warranty — "illustration" is a legacy/unused DB comment artifact,
// never read or written anywhere in the app).
export interface SpecialQuotationLineItem {
  description: string;
  qty: string;
  unit: string;
  unitPrice: string;
  total: string;
  notes: string;
  warranty: string;
}

// ============ SPECIAL QUOTATION TEMPLATES ============
export interface SpecialQuotationTemplate {
  id: number;
  name: string;
  description: string | null;
  systemTitle: string | null;
  systemDescription: string | null;
  kwRating: string | null;
  setupType: string | null;
  items: SpecialQuotationLineItem[] | null;
  subtotal: string | null;
  vatRate: string | null;
  discount: string | null;
  remarks: string | null;
  warrantyClaims: string | null;
  paymentTerms: string | null;
  paymentDetails: string | null;
  deliveryTerms: string | null;
  preparedBy: string | null;
  contactInfo: string | null;
  isActive: number;
  createdBy: number | null;
  createdAt: Date;
  updatedAt: Date;
}

// ============ SPECIAL QUOTATIONS (instances from templates) ============
export interface SpecialQuotation {
  id: number;
  templateId: number | null;
  quotationNumber: string;
  date: Date | null;
  customerName: string | null;
  customerAddress: string | null;
  systemTitle: string | null;
  systemDescription: string | null;
  kwRating: string | null;
  setupType: string | null;
  items: SpecialQuotationLineItem[] | null;
  subtotal: string | null;
  vatRate: string | null;
  vatAmount: string | null;
  discount: string | null;
  total: string | null;
  remarks: string | null;
  warrantyClaims: string | null;
  paymentTerms: string | null;
  paymentDetails: string | null;
  deliveryTerms: string | null;
  preparedBy: string | null;
  contactInfo: string | null;
  status: "draft" | "sent" | "accepted" | "rejected";
  createdBy: number | null;
  createdByName: string | null;
  createdAt: Date;
  updatedAt: Date;
}

// ============ TWO-FACTOR AUTH CODES ============
export interface TwoFactorCode {
  id: number;
  userId: number;
  code: string;
  expiresAt: Date;
  used: boolean;
  createdAt: Date;
}

// ============ INVENTORY: ITEM PRICE HISTORY ============
export interface ItemPriceHistory {
  id: number;
  itemId: number;
  priceType: "purchase" | "selling";
  oldPrice: string | null;
  newPrice: string | null;
  changedBy: number | null;
  changedByName: string | null;
  notes: string | null;
  createdAt: Date;
}

/** money(1234.5) => "1234.50" — matches drizzle decimal column string wire-shape. */
export function money(n: number): string {
  return n.toFixed(2);
}

// ============ CASH REQUESTS ============
/** One line entry inside a cash request (e.g. Fuel — ₱2,000). */
export interface CashRequestItem {
  purposeOptionId: number;
  purposeLabel: string; // denormalized at request time
  amount: string;
}

// One accounted expense within a liquidation — what the cash was actually spent
// on after it was received (with an optional link back to a requested purpose).
export interface CashLiquidationItem {
  purposeOptionId: number | null; // optional tag back to a requested purpose
  purposeLabel: string | null;
  description: string;            // what was actually bought / paid for
  payee: string | null;          // vendor / person paid
  spentDate: Date | null;
  amount: string;                // actual amount spent on this line
  // Admin's per-line decision. Absent = "pending" (not yet reviewed). Accepted =
  // liquidated properly; rejected = disallowed, charged back to the receiver.
  status?: "pending" | "accepted" | "rejected";
  rejectionReason?: string | null;
}

// The accounting of a received cash request: how it was spent, what was
// returned, and the resulting variance. Submitted by a sub-admin, then verified
// by an admin — this is what proves the money went where it was requested.
export interface CashLiquidation {
  items: CashLiquidationItem[];
  totalSpent: string;
  amountReturned: string; // leftover cash handed back to the cashbox
  overspend: string;      // spent beyond the cash received (to reimburse), else "0"
  unaccounted: string;    // received but neither spent nor returned (holder owes), else "0"
  notes: string | null;
  status: "submitted" | "verified" | "rejected";
  rejectionReason: string | null; // admin's note when sent back for correction
  submittedBy: number | null;
  submittedByName: string | null;
  submittedAt: Date | null;
  verifiedBy: number | null;
  verifiedByName: string | null;
  verifiedAt: Date | null;
}

// One settlement event that closes part of a cash request's outstanding balance:
//   return    = receiver handed leftover cash back to the office
//   charge    = receiver repaid a disallowed (rejected) expense
//   reimburse = office paid the receiver back (they overspent on accepted items)
export interface CashSettlementEntry {
  type: "return" | "charge" | "reimburse";
  amount: string;
  date: Date | null;
  notes: string | null;
  recordedBy: number | null;
  recordedByName: string | null;
  createdAt: Date;
}

export interface CashRequest {
  id: string; // "cr-0701053" — the Firestore doc id itself, not a numeric surrogate
  month: number; // 1-12, month this request is attributed to
  year: number;
  monthSeq: number; // per-month counter value
  yearSeq: number; // running yearly counter value
  // A request can hold several entries. Records created before multi-entry
  // support have no `items` — read them through the normaliser, which falls
  // back to the single legacy purpose/amount below.
  items?: CashRequestItem[];
  purposeOptionId: number; // config_options row id, category "cash_request_purpose"
  purposeLabel: string; // denormalized at request time
  amount: string; // total requested across all items
  // Cash the admin actually released, decided at approval — can exceed the
  // requested amount ("a little extra"). Absent = same as `amount`. This is the
  // baseline everything is accounted against once received.
  releasedAmount?: string;
  isOldRecord: boolean;
  status: "pending" | "approved" | "rejected";
  received: boolean;
  requestedBy: number;
  requestedByName: string;
  decidedBy: number | null;
  decidedByName: string | null;
  decidedAt: Date | null;
  receivedAt: Date | null;
  // Who confirmed receipt of the cash. Need not be the requester — any sub-admin
  // can receive it. Absent on records created before this was tracked.
  receivedBy?: number | null;
  receivedByName?: string | null;
  notes: string | null;
  // Admin's reason for rejecting, kept separate from the requester's own `notes`.
  // Absent (`undefined`) on requests rejected before this field existed.
  rejectionReason: string | null;
  // Filled once the received cash is accounted for. Absent = not yet liquidated.
  liquidation?: CashLiquidation | null;
  // Recorded returns / charge repayments / reimbursements that close the
  // outstanding balance. Absent = nothing settled yet.
  settlements?: CashSettlementEntry[];
  createdAt: Date;
  updatedAt: Date;
}

// ============ NOTIFICATIONS ============
export interface Notification {
  id: number;
  userId: number;
  type: "cash_request_created" | "cash_request_approved" | "cash_request_rejected" | "cash_request_received" | "cash_liquidation_submitted" | "cash_liquidation_verified" | "cash_liquidation_rejected" | "cash_settlement_recorded";
  message: string;
  link: string | null;
  entityId: string | null;
  read: boolean;
  createdAt: Date;
}

// ============ RETAIL SALES ============
// Walk-in product sales, distinct from the Projects (installation job) flow.
// Every line item must reference a real inventory_items row — enforced server-side
// in server/routers.ts, never trust a client-supplied itemId/price/total.
export interface RetailSale {
  id: number;
  contactId: number;
  // Denormalized at sale time from the Contact; re-derived from the live contact on
  // read (see personName/nameFor in server/routers.ts) and falls back to this snapshot
  // if the contact has since been deleted.
  customerName: string | null;
  saleDate: Date;
  subtotal: string;
  totalAmount: string;
  notes: string | null;
  createdBy: number | null;
  createdByName: string | null;
  createdAt: Date;
  updatedAt: Date;
}

// ============ RETAIL PAYMENT REMITTANCE ============
// One remittance record per retail sale: how the customer paid, and whether/where
// the collected money was deposited — an audit trail from collection to deposit.
export interface RetailRemittance {
  id: number;
  retailSaleId: number;
  paymentMethod: string | null; // how the customer paid (from payment_method config)
  amount: string;               // amount remitted (defaults to the sale total)
  deposited: boolean;            // claimed deposited by whoever recorded it
  depositAccount: string | null; // where it was deposited (from deposit_account config)
  depositDate: Date | null;
  reference: string | null;      // deposit slip / reference number
  notes: string | null;
  // Admin verification: only an admin can confirm the deposit is genuine.
  // Any edit to the remittance clears approval so it must be re-verified.
  approved: boolean;
  approvedBy: number | null;
  approvedByName: string | null;
  approvedAt: Date | null;
  recordedBy: number | null;
  recordedByName: string | null;
  createdAt: Date;
  updatedAt: Date;
}

// ============ RETAIL SALE LINE ITEMS ============
export interface RetailSaleItem {
  id: number;
  retailSaleId: number;
  itemId: number;
  // Snapshot of the inventory_items row at time of sale — prices and descriptions
  // change, and the sale record must not silently rewrite history.
  itemName: string | null;
  itemSku: string | null;
  description: string | null;
  unit: string | null;
  quantity: number;
  unitPrice: string;
  lineTotal: string;
  createdAt: Date;
}

// ============ MAINTENANCE REQUESTS ============
/** The three request kinds share one collection and one shape; the sub-tabs in the
 * UI just filter on requestType. Prefixes: MR- maintenance, RP- repair, WR- warranty. */
export type MaintenanceRequestType = "maintenance" | "repair" | "warranty";
export type MaintenanceWorkStatus = "pending" | "in_progress" | "completed";
export type MaintenancePaymentStatus = "unpaid" | "paid";

export interface MaintenanceRequest {
  id: number;
  requestNumber: string; // "MR-0001" / "RP-0001" / "WR-0001", unique per type
  requestType: MaintenanceRequestType;
  // Customer comes from the Contacts list. customerName is a snapshot taken at
  // creation and re-derived from the live contact on read; it is the fallback if
  // the contact is later deleted. address is snapshotted (prefilled from the
  // contact) but editable per request.
  contactId: number;
  customerName: string | null;
  address: string | null;
  // Free-text description of the work to be done (nature of the repair/warranty).
  nature: string;
  // Amount to pay, set by the admin/sub-admin. May be "0.00" (e.g. in-warranty work).
  amount: string;
  workStatus: MaintenanceWorkStatus;
  // Payment monitoring — a simple paid/unpaid flag plus how it was paid.
  paymentStatus: MaintenancePaymentStatus;
  paymentMethod: string | null; // Cash / GCash / Check / Online Transfer
  paymentDate: Date | null;
  paymentReference: string | null; // check no., GCash ref, etc.
  // Where the received money was banked. Only meaningful once paid. depositAccount
  // comes from the deposit_account config (the same list as retail/project payments).
  deposited?: boolean;
  depositAccount?: string | null;
  depositDate?: Date | null;
  depositReference?: string | null; // deposit slip / reference number
  depositRecordedBy?: number | null;
  depositRecordedByName?: string | null;
  // Admin verification that the deposit is genuine (the admin has seen it).
  depositApproved?: boolean;
  depositApprovedBy?: number | null;
  depositApprovedByName?: string | null;
  depositApprovedAt?: Date | null;
  notes: string | null;
  createdBy: number | null;
  createdByName: string | null;
  createdAt: Date;
  updatedAt: Date;
}

// ---------------------------------------------------------------------------
// Telegram AI assistant bots (new feature — separate from all CRM figures).
// These collections only hold the bots' own linking, messages, tasks and
// logs. Nothing here changes stock, billing, payments or any CRM total; the
// bots read CRM data and write ONLY to these tables. Built engine-first, then
// rolled out Wave 1 (master/daniella/jodie) then Wave 2 (geyradie/gil).
// ---------------------------------------------------------------------------

// The five bots. One per person; "master" is Solomon's.
export type BotKey = "master" | "daniella" | "jodie" | "geyradie" | "gil";

// The language a bot speaks TO its person (all bots understand EN/TL/Bisaya in).
export type BotLanguage = "en" | "bisaya";

// Links a single Telegram account to one bot/person via a one-time invite.
// telegramUserId is null until the person opens their invite link and is then
// locked to that account; the bot answers only linked accounts.
export interface BotAccount {
  id: number;
  botKey: BotKey;
  personName: string;          // e.g. "Jodie"
  language: BotLanguage;       // en for master/daniella/jodie; bisaya for gil/geyradie
  // The bot's Telegram @username, which Solomon gets from BotFather when he
  // creates the bot. Null until he enters it; the full invite link needs it.
  botUsername: string | null;
  inviteToken: string;         // random one-time token embedded in the t.me deep link
  telegramUserId: number | null;   // set on first use of the invite, then fixed
  telegramUsername: string | null;
  linked: boolean;
  linkedAt: Date | null;
  active: boolean;             // admin can pause a bot without deleting it
  createdAt: Date;
  updatedAt: Date;
}

// Every message in or out, for the logs and for Solomon's summaries.
export type BotMessageDirection = "in" | "out";
export type BotMessageKind =
  | "reminder" | "summary" | "answer" | "reply" | "verify" | "announcement" | "system";
export interface BotMessage {
  id: number;
  botKey: BotKey;
  direction: BotMessageDirection;
  kind: BotMessageKind;
  telegramUserId: number | null;
  text: string;                // original text (translation, if any, kept separately)
  translatedText?: string | null; // e.g. Bisaya reply translated to EN for the master bot
  taskId?: number | null;      // the daily task this relates to, when it does
  dateKey?: string | null;     // "YYYY-MM-DD" (Asia/Manila) this belongs to
  createdAt: Date;
}

// An editable daily checklist item for a bot. Solomon can add/change/remove
// these by chat with the master bot, so they are DATA, not hardcoded.
export interface BotDailyTask {
  id: number;
  botKey: BotKey;
  title: string;               // e.g. "Update payments and follow up unpaid customers"
  detail: string | null;       // longer guidance shown to the person
  // How the CRM can confirm it was done, when it can (free-text hint used by the
  // verify step and shown in Solomon's unverified list). null = cannot auto-verify.
  verifyHint: string | null;
  active: boolean;
  sortOrder: number;
  createdAt: Date;
  updatedAt: Date;
}

// Per-day state of one task. "unverified" = staff said done but the CRM does
// not show it yet; only "done" once the CRM confirms (where it can).
export type BotTaskState =
  | "pending" | "reminded" | "unverified" | "done" | "no_reply" | "skipped";
export interface BotTaskStatus {
  id: number;
  taskId: number;
  botKey: BotKey;
  dateKey: string;             // "YYYY-MM-DD" (Asia/Manila)
  state: BotTaskState;
  note: string | null;         // e.g. which project / what is missing
  remindedAt?: Date | null;
  updatedAt: Date;
}

// Editable list of non-working days. Sundays are skipped in code; this holds
// PH national and Ormoc City local holidays, plus any "no work" date Solomon
// declares by chat. scope is for the admin's reference only.
export type BotHolidayScope = "ph" | "ormoc" | "custom";
export interface BotHoliday {
  id: number;
  dateKey: string;             // "YYYY-MM-DD" (Asia/Manila)
  name: string;
  scope: BotHolidayScope;
  active: boolean;
  createdAt: Date;
}
