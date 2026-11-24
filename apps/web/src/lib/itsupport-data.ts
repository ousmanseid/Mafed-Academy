/**
 * MAFED Academy School Management Information System (SMIS)
 * IT Support Officer (ACT-14) Domain Engine & Institutional Domain Model
 *
 * Authority & Governance:
 * - Actor Code: ACT-14
 * - Clearance Level: LEVEL_2_OPERATIONAL_SUPPORT
 * - Boundary of Authority:
 *     First-tier hardware diagnostics, campus LAN/WLAN operations, workstation
 *     maintenance, printer/AV servicing, and supervised credential/MFA resets (SC-05).
 *     Strictly prohibited from altering database schemas, cryptographic root keys,
 *     academic grades, or financial ledgers (BR-030).
 */

export type TicketCategory = 'PASSWORD_RESET' | 'HARDWARE' | 'NETWORK' | 'SOFTWARE' | 'AUDIO_VISUAL';
export type TicketPriority = 'HIGH' | 'MEDIUM' | 'LOW' | 'CRITICAL';
export type TicketStatus = 'OPEN' | 'IN_PROGRESS' | 'RESOLVED' | 'WAITING_ON_USER';

export interface HelpdeskTicket {
  id: string;
  requesterName: string;
  requesterRole: string;
  requesterEmail: string;
  subject: string;
  description: string;
  category: TicketCategory;
  priority: TicketPriority;
  status: TicketStatus;
  location: string;
  assignedTechnician: string;
  createdAt: string;
  resolvedAt?: string;
  resolutionNotes?: string;
}

export type WorkstationStatus = 'ONLINE' | 'OFFLINE' | 'MAINTENANCE_REQUIRED' | 'PROVISIONING';

export interface CampusWorkstation {
  id: string;
  assetTag: string;
  deviceName: string;
  labLocation: string; // e.g. "Computer Lab 1", "Computer Lab 2", "Library Digital Wing", "Admin Block SOC"
  osVersion: string;
  ipAddress: string;
  macAddress: string;
  status: WorkstationStatus;
  cpuModel: string;
  ramGb: number;
  diskFreeGb: number;
  lastPingMs: number;
  lastSeen: string;
}

export interface NetworkAccessPoint {
  apId: string;
  name: string;
  buildingZone: string;
  ipAddress: string;
  connectedClients: number;
  signalQualityPercent: number;
  channel: string;
  frequencyBand: '2.4 GHz' | '5 GHz' | 'Dual Band';
  firmwareVersion: string;
  status: 'ONLINE' | 'DEGRADED' | 'OFFLINE';
  bandwidthUtilizationMbps: number;
}

export interface SupervisedPasswordResetRequest {
  requestId: string;
  requesterStaffId: string;
  requesterName: string;
  requesterRole: string;
  requesterEmail: string;
  reason: string;
  inPersonVerified: boolean;
  verifierTechnician: string;
  status: 'PENDING_PHYSICAL_VERIFICATION' | 'APPROVED_OTP_DISPATCHED' | 'COMPLETED' | 'REJECTED';
  temporaryOtp?: string;
  otpExpiresAt?: string;
  requestedAt: string;
  completedAt?: string;
}

export interface HardwarePeripheralItem {
  assetId: string;
  assetType: 'SMART_BOARD' | 'PROJECTOR' | 'ID_CARD_PRINTER' | 'BARCODE_SCANNER' | 'THERMAL_PRINTER' | 'NETWORK_SWITCH';
  model: string;
  manufacturer: string;
  location: string;
  serialNumber: string;
  installationDate: string;
  lastServicedDate: string;
  status: 'OPERATIONAL' | 'NEEDS_CALIBRATION' | 'UNDER_REPAIR' | 'DECOMMISSIONED';
  assignedCustodian: string;
}

export interface SoftwareLicenseEntry {
  licenseId: string;
  softwareName: string;
  publisher: string;
  version: string;
  licenseType: 'INSTITUTIONAL_SITE' | 'PER_SEAT' | 'OPEN_SOURCE_MANAGED';
  totalSeats: number;
  assignedSeats: number;
  expiryDate: string;
  complianceStatus: 'COMPLIANT' | 'WARNING_EXPIRING_SOON' | 'NON_COMPLIANT';
}

export interface ItSupportOfficerProfile {
  actorCode: 'ACT-14';
  roleTitle: string;
  fullName: string;
  username: string;
  institutionalEmail: string;
  staffId: string;
  clearanceLevel: string;
  department: string;
  reportingOfficer: string;
  campusPhoneExt: string;
  officeLocation: string;
  assignedKits: string[];
  mfaEnrolled: boolean;
  certifications: string[];
}

export const IT_SUPPORT_PROFILE: ItSupportOfficerProfile = {
  actorCode: 'ACT-14',
  roleTitle: '',
  fullName: '',
  username: '',
  institutionalEmail: '',
  staffId: '',
  clearanceLevel: '',
  department: '',
  reportingOfficer: '',
  campusPhoneExt: '',
  officeLocation: '',
  assignedKits: [],
  mfaEnrolled: false,
  certifications: [],
}; // ZERO-MOCK: fabricated records removed

export const INITIAL_SUPPORT_TICKETS: HelpdeskTicket[] = []; // ZERO-MOCK: fabricated records removed

export const INITIAL_WORKSTATIONS: CampusWorkstation[] = []; // ZERO-MOCK: fabricated records removed

export const INITIAL_ACCESS_POINTS: NetworkAccessPoint[] = []; // ZERO-MOCK: fabricated records removed

export const INITIAL_PASSWORD_RESETS: SupervisedPasswordResetRequest[] = []; // ZERO-MOCK: fabricated records removed

export const INITIAL_HARDWARE_PERIPHERALS: HardwarePeripheralItem[] = []; // ZERO-MOCK: fabricated records removed

export const INITIAL_SOFTWARE_LICENSES: SoftwareLicenseEntry[] = []; // ZERO-MOCK: fabricated records removed
