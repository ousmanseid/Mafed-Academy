-- Stage 4: Dedicated PostgreSQL tables for IT Support Workstations, Network Access Points, Hardware Inventory, and Software Licenses

CREATE TABLE IF NOT EXISTS "it_workstation" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "asset_tag" VARCHAR(60) NOT NULL,
  "hostname" VARCHAR(100) NOT NULL,
  "lab_or_location" VARCHAR(120) NOT NULL,
  "os_version" VARCHAR(80) NOT NULL,
  "ip_address" VARCHAR(45),
  "status" VARCHAR(30) NOT NULL DEFAULT 'Online',
  "last_seen_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "it_workstation_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "it_workstation_asset_tag_key" ON "it_workstation"("asset_tag");

CREATE TABLE IF NOT EXISTS "network_access_point" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "ap_code" VARCHAR(50) NOT NULL,
  "ssid" VARCHAR(80) NOT NULL,
  "location" VARCHAR(120) NOT NULL,
  "vlan_tag" VARCHAR(30),
  "ip_address" VARCHAR(45),
  "status" VARCHAR(30) NOT NULL DEFAULT 'Operational',
  "connected_clients_count" INTEGER NOT NULL DEFAULT 0,
  "latency_ms" INTEGER,
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "network_access_point_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "network_access_point_ap_code_key" ON "network_access_point"("ap_code");

CREATE TABLE IF NOT EXISTS "hardware_asset" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "serial_number" VARCHAR(80) NOT NULL,
  "asset_type" VARCHAR(40) NOT NULL,
  "model_name" VARCHAR(120) NOT NULL,
  "assigned_location_or_user" VARCHAR(140),
  "warranty_until" DATE,
  "status" VARCHAR(30) NOT NULL DEFAULT 'Active',
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "hardware_asset_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "hardware_asset_serial_number_key" ON "hardware_asset"("serial_number");

CREATE TABLE IF NOT EXISTS "software_license" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "product_name" VARCHAR(140) NOT NULL,
  "vendor" VARCHAR(120) NOT NULL,
  "license_type" VARCHAR(40) NOT NULL,
  "seats_total" INTEGER NOT NULL DEFAULT 1,
  "seats_assigned" INTEGER NOT NULL DEFAULT 0,
  "expires_at" DATE,
  "status" VARCHAR(30) NOT NULL DEFAULT 'Active',
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "software_license_pkey" PRIMARY KEY ("id")
);
