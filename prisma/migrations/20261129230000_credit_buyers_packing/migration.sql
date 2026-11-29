-- CreateEnum
CREATE TYPE "PurchaseKind" AS ENUM ('GODOWN', 'SHOP_BILL', 'OPENING');

-- CreateEnum
CREATE TYPE "SaleKind" AS ENUM ('SALE', 'OPENING');

-- CreateEnum
CREATE TYPE "KhataKind" AS ENUM ('CREDIT', 'REPAYMENT', 'OPENING');

-- CreateEnum
CREATE TYPE "PayMode" AS ENUM ('CASH', 'UPI');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "MoneyKind" ADD VALUE 'BUYER_PAYMENT';
ALTER TYPE "MoneyKind" ADD VALUE 'OPENING';

-- AlterEnum
ALTER TYPE "StockMoveKind" ADD VALUE 'SALE';

-- DropIndex
DROP INDEX "MoneyEntry_closeId_idx";

-- AlterTable
ALTER TABLE "Item" ADD COLUMN     "avgCost" DOUBLE PRECISION,
ADD COLUMN     "reorderBase" INTEGER;

-- AlterTable
ALTER TABLE "MoneyEntry" ADD COLUMN     "buyerId" TEXT,
ADD COLUMN     "requestId" TEXT,
ADD COLUMN     "supplierId" TEXT;

-- AlterTable
ALTER TABLE "OrderLine" ADD COLUMN     "packedQuantity" INTEGER,
ADD COLUMN     "packedVersion" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "Purchase" ADD COLUMN     "billNumber" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "kind" "PurchaseKind" NOT NULL DEFAULT 'GODOWN',
ADD COLUMN     "requestId" TEXT,
ADD COLUMN     "reversedAt" TIMESTAMP(3),
ADD COLUMN     "shopId" TEXT;

-- AlterTable
ALTER TABLE "PurchaseLine" ADD COLUMN     "prevAvgCost" DOUBLE PRECISION;

-- AlterTable
ALTER TABLE "StockCount" ADD COLUMN     "reversedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "StockMove" ADD COLUMN     "costTotalPaise" INTEGER,
ADD COLUMN     "reversesId" TEXT,
ADD COLUMN     "saleId" TEXT;

-- AlterTable
ALTER TABLE "Supplier" ADD COLUMN     "active" BOOLEAN NOT NULL DEFAULT true;

-- CreateTable
CREATE TABLE "PaymentAllocation" (
    "id" TEXT NOT NULL,
    "entryId" TEXT NOT NULL,
    "purchaseId" TEXT NOT NULL,
    "amountPaise" INTEGER NOT NULL,
    "releasedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PaymentAllocation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Buyer" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT NOT NULL DEFAULT '',
    "marginBps" INTEGER NOT NULL DEFAULT 800,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Buyer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BuyerPrice" (
    "id" TEXT NOT NULL,
    "buyerId" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "unitId" TEXT NOT NULL,
    "pricePaise" INTEGER NOT NULL,

    CONSTRAINT "BuyerPrice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Sale" (
    "id" TEXT NOT NULL,
    "kind" "SaleKind" NOT NULL DEFAULT 'SALE',
    "buyerId" TEXT NOT NULL,
    "saleDate" DATE NOT NULL,
    "totalPaise" INTEGER NOT NULL,
    "note" TEXT NOT NULL DEFAULT '',
    "requestId" TEXT,
    "reversedAt" TIMESTAMP(3),
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Sale_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SaleLine" (
    "id" TEXT NOT NULL,
    "saleId" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "unitId" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "baseQuantity" INTEGER NOT NULL,
    "unitPricePaise" INTEGER NOT NULL,
    "totalPaise" INTEGER NOT NULL,

    CONSTRAINT "SaleLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SaleAllocation" (
    "id" TEXT NOT NULL,
    "entryId" TEXT NOT NULL,
    "saleId" TEXT NOT NULL,
    "amountPaise" INTEGER NOT NULL,
    "releasedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SaleAllocation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Customer" (
    "id" TEXT NOT NULL,
    "shopId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT NOT NULL DEFAULT '',
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Customer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "KhataEntry" (
    "id" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "shopId" TEXT NOT NULL,
    "salesDate" DATE NOT NULL,
    "kind" "KhataKind" NOT NULL,
    "amountPaise" INTEGER NOT NULL,
    "mode" "PayMode",
    "note" TEXT NOT NULL DEFAULT '',
    "requestId" TEXT,
    "reversesId" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "KhataEntry_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PaymentAllocation_purchaseId_idx" ON "PaymentAllocation"("purchaseId");

-- CreateIndex
CREATE INDEX "PaymentAllocation_entryId_idx" ON "PaymentAllocation"("entryId");

-- CreateIndex
CREATE UNIQUE INDEX "Buyer_name_key" ON "Buyer"("name");

-- CreateIndex
CREATE UNIQUE INDEX "BuyerPrice_buyerId_itemId_unitId_key" ON "BuyerPrice"("buyerId", "itemId", "unitId");

-- CreateIndex
CREATE UNIQUE INDEX "Sale_requestId_key" ON "Sale"("requestId");

-- CreateIndex
CREATE INDEX "Sale_buyerId_idx" ON "Sale"("buyerId");

-- CreateIndex
CREATE INDEX "Sale_saleDate_idx" ON "Sale"("saleDate");

-- CreateIndex
CREATE INDEX "SaleAllocation_saleId_idx" ON "SaleAllocation"("saleId");

-- CreateIndex
CREATE INDEX "SaleAllocation_entryId_idx" ON "SaleAllocation"("entryId");

-- CreateIndex
CREATE UNIQUE INDEX "Customer_shopId_name_key" ON "Customer"("shopId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "KhataEntry_requestId_key" ON "KhataEntry"("requestId");

-- CreateIndex
CREATE UNIQUE INDEX "KhataEntry_reversesId_key" ON "KhataEntry"("reversesId");

-- CreateIndex
CREATE INDEX "KhataEntry_customerId_idx" ON "KhataEntry"("customerId");

-- CreateIndex
CREATE INDEX "KhataEntry_shopId_salesDate_idx" ON "KhataEntry"("shopId", "salesDate");

-- CreateIndex
CREATE UNIQUE INDEX "MoneyEntry_requestId_key" ON "MoneyEntry"("requestId");

-- CreateIndex
CREATE INDEX "MoneyEntry_supplierId_idx" ON "MoneyEntry"("supplierId");

-- CreateIndex
CREATE INDEX "MoneyEntry_buyerId_idx" ON "MoneyEntry"("buyerId");

-- CreateIndex
CREATE UNIQUE INDEX "MoneyEntry_closeId_kind_key" ON "MoneyEntry"("closeId", "kind");

-- CreateIndex
CREATE UNIQUE INDEX "Purchase_requestId_key" ON "Purchase"("requestId");

-- CreateIndex
CREATE INDEX "Purchase_supplierId_idx" ON "Purchase"("supplierId");

-- CreateIndex
CREATE UNIQUE INDEX "StockMove_reversesId_key" ON "StockMove"("reversesId");

-- AddForeignKey
ALTER TABLE "Purchase" ADD CONSTRAINT "Purchase_shopId_fkey" FOREIGN KEY ("shopId") REFERENCES "Shop"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockMove" ADD CONSTRAINT "StockMove_saleId_fkey" FOREIGN KEY ("saleId") REFERENCES "Sale"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockMove" ADD CONSTRAINT "StockMove_reversesId_fkey" FOREIGN KEY ("reversesId") REFERENCES "StockMove"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MoneyEntry" ADD CONSTRAINT "MoneyEntry_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "Supplier"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MoneyEntry" ADD CONSTRAINT "MoneyEntry_buyerId_fkey" FOREIGN KEY ("buyerId") REFERENCES "Buyer"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentAllocation" ADD CONSTRAINT "PaymentAllocation_entryId_fkey" FOREIGN KEY ("entryId") REFERENCES "MoneyEntry"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentAllocation" ADD CONSTRAINT "PaymentAllocation_purchaseId_fkey" FOREIGN KEY ("purchaseId") REFERENCES "Purchase"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BuyerPrice" ADD CONSTRAINT "BuyerPrice_buyerId_fkey" FOREIGN KEY ("buyerId") REFERENCES "Buyer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BuyerPrice" ADD CONSTRAINT "BuyerPrice_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "Item"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BuyerPrice" ADD CONSTRAINT "BuyerPrice_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "ItemUnit"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Sale" ADD CONSTRAINT "Sale_buyerId_fkey" FOREIGN KEY ("buyerId") REFERENCES "Buyer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Sale" ADD CONSTRAINT "Sale_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SaleLine" ADD CONSTRAINT "SaleLine_saleId_fkey" FOREIGN KEY ("saleId") REFERENCES "Sale"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SaleLine" ADD CONSTRAINT "SaleLine_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "Item"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SaleLine" ADD CONSTRAINT "SaleLine_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "ItemUnit"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SaleAllocation" ADD CONSTRAINT "SaleAllocation_entryId_fkey" FOREIGN KEY ("entryId") REFERENCES "MoneyEntry"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SaleAllocation" ADD CONSTRAINT "SaleAllocation_saleId_fkey" FOREIGN KEY ("saleId") REFERENCES "Sale"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Customer" ADD CONSTRAINT "Customer_shopId_fkey" FOREIGN KEY ("shopId") REFERENCES "Shop"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KhataEntry" ADD CONSTRAINT "KhataEntry_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KhataEntry" ADD CONSTRAINT "KhataEntry_shopId_fkey" FOREIGN KEY ("shopId") REFERENCES "Shop"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KhataEntry" ADD CONSTRAINT "KhataEntry_reversesId_fkey" FOREIGN KEY ("reversesId") REFERENCES "KhataEntry"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KhataEntry" ADD CONSTRAINT "KhataEntry_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Data: keep what the app already knows.
-- 1. The exact average cost starts as the rounded cost.
UPDATE "Item" SET "avgCost" = "costPaise" WHERE "costPaise" IS NOT NULL;

-- 2. Supplier payments made with a purchase now name their supplier.
UPDATE "MoneyEntry" AS e SET "supplierId" = p."supplierId"
FROM "Purchase" AS p
WHERE e."purchaseId" = p."id" AND e."kind" = 'SUPPLIER_PAYMENT';

-- 3. Each such payment is allocated to its bill. A reversed payment's allocation is released.
INSERT INTO "PaymentAllocation" ("id", "entryId", "purchaseId", "amountPaise", "releasedAt", "createdAt")
SELECT 'alloc_' || e."id", e."id", e."purchaseId", -e."amountPaise",
       CASE WHEN EXISTS (SELECT 1 FROM "MoneyEntry" r WHERE r."reversesId" = e."id") THEN now() ELSE NULL END,
       e."createdAt"
FROM "MoneyEntry" AS e
WHERE e."kind" = 'SUPPLIER_PAYMENT' AND e."purchaseId" IS NOT NULL AND e."reversesId" IS NULL AND e."amountPaise" < 0;
