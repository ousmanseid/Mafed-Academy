/**
 * MAFED Academy School Management Information System (SMIS)
 * IT Support Officer (ACT-14) Domain Engine & Institutional Seed Data
 *
 * Authority & Governance:
 * - Actor Code: ACT-14
 * - Full Name: Henok Alemayehu Tadesse
 * - Institutional Email: itsupport@mafed.edu.et
 * - Username: itsupport.henok
 * - Staff ID: STF-IT-001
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
  roleTitle: 'IT Support & Systems Maintenance Specialist',
  fullName: 'Henok Alemayehu Tadesse',
  username: 'itsupport.henok',
  institutionalEmail: 'itsupport@mafed.edu.et',
  staffId: 'STF-IT-001',
  clearanceLevel: 'LEVEL_2_OPERATIONAL_SUPPORT',
  department: 'Campus Information Technology & Technical Services',
  reportingOfficer: 'Dr. Henok Tadesse Wolde (Super Administrator ACT-01)',
  campusPhoneExt: '1044 (IT Operations Desk)',
  officeLocation: 'Block B, Ground Floor, Room B-04 (Network & Hardware NOC)',
  assignedKits: [
    'Fluke MicroScanner Cable Verifier Kit (AST-IT-01)',
    'Zebra ZXP Series 7 ID Card Embosser Programmer',
    'Dell Precision Field Diagnostic Laptop (SN: DL-IT-884)',
    'APC Smart-UPS Calibration Console Lead',
  ],
  mfaEnrolled: true,
  certifications: [
    'CompTIA Security+ (SY0-701)',
    'Cisco Certified Network Associate (CCNA)',
    'MikroTik Certified Network Associate (MTCNA)',
    'PostgreSQL Database Fundamentals & Recovery',
  ],
};

export const INITIAL_SUPPORT_TICKETS: HelpdeskTicket[] = [
  {
    id: 'TCK-2026-081',
    requesterName: 'Alemayehu Hailemariam',
    requesterRole: 'Teacher (TCH-001)',
    requesterEmail: 'alemayehu.haile@mafed.edu.et',
    subject: 'Classroom 11-A Projector Display Connection Cable Issue',
    description: 'Epson EB-X49 ceiling projector flickers intermittently when connecting via HDMI wall plate port 2.',
    category: 'HARDWARE',
    priority: 'HIGH',
    status: 'OPEN',
    location: 'Block A, Floor 2, Room 11-A',
    assignedTechnician: 'Henok Alemayehu Tadesse',
    createdAt: '30 mins ago',
  },
  {
    id: 'TCK-2026-082',
    requesterName: 'Rahel Desta',
    requesterRole: 'Teacher (TCH-002)',
    requesterEmail: 'rahel.desta@mafed.edu.et',
    subject: 'MFA Authenticator Device Replacement & Re-enrollment',
    description: 'Physical phone replaced after screen failure. Needs supervised TOTP secret re-provisioning.',
    category: 'PASSWORD_RESET',
    priority: 'MEDIUM',
    status: 'IN_PROGRESS',
    location: 'High School Staff Room (Block A-102)',
    assignedTechnician: 'Henok Alemayehu Tadesse',
    createdAt: '1 hour ago',
  },
  {
    id: 'TCK-2026-083',
    requesterName: 'Library Staff',
    requesterRole: 'Staff',
    requesterEmail: 'library@mafed.edu.et',
    subject: 'Computer Lab 2 Workstation #14 OS Update Freeze',
    description: 'Workstation LAB2-WS-14 hung at 84% during cumulative Linux security patch rollout.',
    category: 'SOFTWARE',
    priority: 'LOW',
    status: 'OPEN',
    location: 'Library Digital Wing, Lab 2',
    assignedTechnician: 'Henok Alemayehu Tadesse',
    createdAt: '3 hours ago',
  },
  {
    id: 'TCK-2026-084',
    requesterName: 'Yared Getachew Bekele',
    requesterRole: 'Finance Officer (ACT-07)',
    requesterEmail: 'accountant@mafed.edu.et',
    subject: 'Cashier Thermal Slip Printer Paper Jam & Cutter Calibration',
    description: 'Epson TM-T88VI POS printer in Finance Office counter 1 requires knife cutter re-alignment.',
    category: 'HARDWARE',
    priority: 'HIGH',
    status: 'IN_PROGRESS',
    location: 'Administration Building, Finance Suite F-02',
    assignedTechnician: 'Henok Alemayehu Tadesse',
    createdAt: '4 hours ago',
  },
  {
    id: 'TCK-2026-085',
    requesterName: 'Meseret Wolde Tadesse',
    requesterRole: 'Registrar (ACT-04)',
    requesterEmail: 'registrar@mafed.edu.et',
    subject: 'Zebra PVC Card Printer Ribbon Replacement',
    description: 'YMCKO 5-panel dye sublimation ribbon exhausted during new student intake card batch printing.',
    category: 'HARDWARE',
    priority: 'MEDIUM',
    status: 'RESOLVED',
    location: 'Registrar Vault R-01',
    assignedTechnician: 'Henok Alemayehu Tadesse',
    createdAt: 'Yesterday, 14:15',
    resolvedAt: 'Yesterday, 15:40',
    resolutionNotes: 'Installed new genuine Zebra 200-print ribbon roll (Lot #ZB-9921) and ran test print card successfully.',
  },
  {
    id: 'TCK-2026-086',
    requesterName: 'Kassahun Belayneh',
    requesterRole: 'School Board (ACT-15)',
    requesterEmail: 'board@mafed.edu.et',
    subject: 'Boardroom Video Conference Polycom Microphone Balancing',
    description: 'Remote board attendees reported minor echo during quarterly hybrid meeting test.',
    category: 'AUDIO_VISUAL',
    priority: 'MEDIUM',
    status: 'RESOLVED',
    location: 'Executive Boardroom, Floor 3',
    assignedTechnician: 'Henok Alemayehu Tadesse',
    createdAt: '2 days ago',
    resolvedAt: '2 days ago',
    resolutionNotes: 'Re-calibrated Poly Studio acoustic fence perimeter and updated firmware to build v2.4.1.',
  },
];

export const INITIAL_WORKSTATIONS: CampusWorkstation[] = [
  {
    id: 'ws-lab1-01',
    assetTag: 'AST-LAB1-001',
    deviceName: 'LAB1-WS-01',
    labLocation: 'Computer Lab 1 (Block B-101)',
    osVersion: 'Ubuntu 24.04 LTS (x86_64)',
    ipAddress: '10.0.2.11',
    macAddress: 'D8:5E:D3:44:01:A1',
    status: 'ONLINE',
    cpuModel: 'Intel Core i5-12400 (6C/12T @ 4.4GHz)',
    ramGb: 16,
    diskFreeGb: 312,
    lastPingMs: 1.4,
    lastSeen: 'Just now',
  },
  {
    id: 'ws-lab1-02',
    assetTag: 'AST-LAB1-002',
    deviceName: 'LAB1-WS-02',
    labLocation: 'Computer Lab 1 (Block B-101)',
    osVersion: 'Ubuntu 24.04 LTS (x86_64)',
    ipAddress: '10.0.2.12',
    macAddress: 'D8:5E:D3:44:01:A2',
    status: 'ONLINE',
    cpuModel: 'Intel Core i5-12400 (6C/12T @ 4.4GHz)',
    ramGb: 16,
    diskFreeGb: 320,
    lastPingMs: 1.2,
    lastSeen: 'Just now',
  },
  {
    id: 'ws-lab1-03',
    assetTag: 'AST-LAB1-003',
    deviceName: 'LAB1-WS-03',
    labLocation: 'Computer Lab 1 (Block B-101)',
    osVersion: 'Ubuntu 24.04 LTS (x86_64)',
    ipAddress: '10.0.2.13',
    macAddress: 'D8:5E:D3:44:01:A3',
    status: 'ONLINE',
    cpuModel: 'Intel Core i5-12400 (6C/12T @ 4.4GHz)',
    ramGb: 16,
    diskFreeGb: 298,
    lastPingMs: 1.5,
    lastSeen: 'Just now',
  },
  {
    id: 'ws-lab2-14',
    assetTag: 'AST-LAB2-014',
    deviceName: 'LAB2-WS-14',
    labLocation: 'Computer Lab 2 (Block B-102)',
    osVersion: 'Ubuntu 24.04 LTS (x86_64)',
    ipAddress: '10.0.3.24',
    macAddress: 'D8:5E:D3:44:02:14',
    status: 'MAINTENANCE_REQUIRED',
    cpuModel: 'AMD Ryzen 5 5600G (6C/12T)',
    ramGb: 16,
    diskFreeGb: 145,
    lastPingMs: 28.4,
    lastSeen: '12 mins ago',
  },
  {
    id: 'ws-lib-01',
    assetTag: 'AST-LIB-001',
    deviceName: 'LIB-OPAC-01',
    labLocation: 'Library Ground Floor (OPAC Terminal)',
    osVersion: 'Debian 12 Kiosk Mode',
    ipAddress: '10.0.4.10',
    macAddress: 'B4:2E:99:11:AA:01',
    status: 'ONLINE',
    cpuModel: 'Intel Pentium Gold G6400',
    ramGb: 8,
    diskFreeGb: 180,
    lastPingMs: 2.1,
    lastSeen: 'Just now',
  },
  {
    id: 'ws-admin-soc',
    assetTag: 'AST-ADM-004',
    deviceName: 'SOC-DIAG-01',
    labLocation: 'IT Operations Room B-04',
    osVersion: 'Fedora Workstation 40',
    ipAddress: '10.0.1.25',
    macAddress: 'F0:18:98:88:9C:EE',
    status: 'ONLINE',
    cpuModel: 'Intel Core i7-13700 (16C/24T)',
    ramGb: 32,
    diskFreeGb: 820,
    lastPingMs: 0.6,
    lastSeen: 'Just now',
  },
];

export const INITIAL_ACCESS_POINTS: NetworkAccessPoint[] = [
  {
    apId: 'AP-BLK-A1',
    name: 'Block A Floor 1 - Academic Corridor',
    buildingZone: 'Block A (High School)',
    ipAddress: '10.0.10.11',
    connectedClients: 34,
    signalQualityPercent: 98,
    channel: 'Ch 6 / 36',
    frequencyBand: 'Dual Band',
    firmwareVersion: 'UniFi OS v3.2.12',
    status: 'ONLINE',
    bandwidthUtilizationMbps: 18.5,
  },
  {
    apId: 'AP-BLK-A2',
    name: 'Block A Floor 2 - Senior Classrooms',
    buildingZone: 'Block A (High School)',
    ipAddress: '10.0.10.12',
    connectedClients: 42,
    signalQualityPercent: 95,
    channel: 'Ch 11 / 44',
    frequencyBand: 'Dual Band',
    firmwareVersion: 'UniFi OS v3.2.12',
    status: 'ONLINE',
    bandwidthUtilizationMbps: 24.1,
  },
  {
    apId: 'AP-BLK-B1',
    name: 'Block B Ground - STEM & Computer Labs',
    buildingZone: 'Block B (Laboratories)',
    ipAddress: '10.0.10.21',
    connectedClients: 58,
    signalQualityPercent: 99,
    channel: 'Ch 1 / 40',
    frequencyBand: 'Dual Band',
    firmwareVersion: 'UniFi OS v3.2.12',
    status: 'ONLINE',
    bandwidthUtilizationMbps: 32.8,
  },
  {
    apId: 'AP-LIB-01',
    name: 'Library & Learning Commons Center',
    buildingZone: 'Library Pavilion',
    ipAddress: '10.0.10.31',
    connectedClients: 29,
    signalQualityPercent: 92,
    channel: 'Ch 6 / 48',
    frequencyBand: 'Dual Band',
    firmwareVersion: 'UniFi OS v3.2.12',
    status: 'ONLINE',
    bandwidthUtilizationMbps: 14.2,
  },
  {
    apId: 'AP-ADM-01',
    name: 'Administration & Registrar Suite',
    buildingZone: 'Admin Block',
    ipAddress: '10.0.10.41',
    connectedClients: 16,
    signalQualityPercent: 99,
    channel: 'Ch 11 / 149',
    frequencyBand: 'Dual Band',
    firmwareVersion: 'UniFi OS v3.2.12',
    status: 'ONLINE',
    bandwidthUtilizationMbps: 8.7,
  },
];

export const INITIAL_PASSWORD_RESETS: SupervisedPasswordResetRequest[] = [
  {
    requestId: 'RST-2026-041',
    requesterStaffId: 'STF-TCH-002',
    requesterName: 'Rahel Desta',
    requesterRole: 'Teacher (Chemistry)',
    requesterEmail: 'rahel.desta@mafed.edu.et',
    reason: 'Handset replacement; physical verification completed at IT NOC desk.',
    inPersonVerified: true,
    verifierTechnician: 'Henok Alemayehu Tadesse (STF-IT-001)',
    status: 'PENDING_PHYSICAL_VERIFICATION',
    requestedAt: '1 hour ago',
  },
  {
    requestId: 'RST-2026-040',
    requesterStaffId: 'STF-ADM-005',
    requesterName: 'Biruk Kidane Tesfaye',
    requesterRole: 'Admissions Officer (ACT-05)',
    requesterEmail: 'admissions@mafed.edu.et',
    reason: 'Routine quarterly credential cycle; authenticated with physical staff ID card.',
    inPersonVerified: true,
    verifierTechnician: 'Henok Alemayehu Tadesse (STF-IT-001)',
    status: 'COMPLETED',
    temporaryOtp: 'MF-882914',
    otpExpiresAt: '2026-11-21 16:30',
    requestedAt: 'Yesterday, 11:00',
    completedAt: 'Yesterday, 11:15',
  },
  {
    requestId: 'RST-2026-039',
    requesterStaffId: 'STF-HR-003',
    requesterName: 'Selamawit Girma Mengesha',
    requesterRole: 'HR Officer (ACT-06)',
    requesterEmail: 'hr@mafed.edu.et',
    reason: 'TOTP sync drift after international time zone update.',
    inPersonVerified: true,
    verifierTechnician: 'Henok Alemayehu Tadesse (STF-IT-001)',
    status: 'COMPLETED',
    temporaryOtp: 'MF-441092',
    otpExpiresAt: '2026-11-20 14:00',
    requestedAt: '2 days ago',
    completedAt: '2 days ago',
  },
];

export const INITIAL_HARDWARE_PERIPHERALS: HardwarePeripheralItem[] = [
  {
    assetId: 'AV-SB-01',
    assetType: 'SMART_BOARD',
    model: 'Smart Board MX075-V3 (75" 4K Interactive)',
    manufacturer: 'SMART Technologies',
    location: 'Computer Lab 1 (Block B-101)',
    serialNumber: 'SB-75-99218',
    installationDate: '2025-08-15',
    lastServicedDate: '2026-10-10',
    status: 'OPERATIONAL',
    assignedCustodian: 'Henok Alemayehu Tadesse',
  },
  {
    assetId: 'AV-PRJ-08',
    assetType: 'PROJECTOR',
    model: 'Epson EB-X49 3600-Lumen 3LCD',
    manufacturer: 'Epson',
    location: 'Classroom 11-A (Block A)',
    serialNumber: 'EP-EB-44120',
    installationDate: '2025-09-01',
    lastServicedDate: '2026-11-02',
    status: 'NEEDS_CALIBRATION',
    assignedCustodian: 'Alemayehu Hailemariam (TCH-001)',
  },
  {
    assetId: 'PRN-ID-01',
    assetType: 'ID_CARD_PRINTER',
    model: 'ZXP Series 7 Dual-Sided Card Printer',
    manufacturer: 'Zebra Technologies',
    location: 'Registrar Secure Records Vault (R-01)',
    serialNumber: 'ZB-ZXP7-5501',
    installationDate: '2024-11-10',
    lastServicedDate: '2026-11-20',
    status: 'OPERATIONAL',
    assignedCustodian: 'Meseret Wolde Tadesse (ACT-04)',
  },
  {
    assetId: 'PRN-POS-01',
    assetType: 'THERMAL_PRINTER',
    model: 'TM-T88VI Thermal Receipt Printer (USB + Eth)',
    manufacturer: 'Epson',
    location: 'Finance Office Cashier Counter (F-02)',
    serialNumber: 'EP-TM88-8812',
    installationDate: '2025-01-20',
    lastServicedDate: '2026-11-21',
    status: 'UNDER_REPAIR',
    assignedCustodian: 'Yared Getachew Bekele (ACT-07)',
  },
  {
    assetId: 'NET-SW-CORE',
    assetType: 'NETWORK_SWITCH',
    model: 'UniFi Switch Pro 48 PoE (750W Redundant)',
    manufacturer: 'Ubiquiti Inc.',
    location: 'Server Room NOC Rack A',
    serialNumber: 'UB-USW48-0019',
    installationDate: '2024-06-01',
    lastServicedDate: '2026-11-15',
    status: 'OPERATIONAL',
    assignedCustodian: 'Henok Alemayehu Tadesse',
  },
];

export const INITIAL_SOFTWARE_LICENSES: SoftwareLicenseEntry[] = [
  {
    licenseId: 'LIC-OS-UBUNTU',
    softwareName: 'Canonical Ubuntu Pro Enterprise Desktop',
    publisher: 'Canonical Ltd.',
    version: '24.04 LTS Noble Numbat',
    licenseType: 'INSTITUTIONAL_SITE',
    totalSeats: 120,
    assignedSeats: 88,
    expiryDate: '2029-04-30',
    complianceStatus: 'COMPLIANT',
  },
  {
    licenseId: 'LIC-UNIFI-NOC',
    softwareName: 'UniFi Network Application Enterprise Controller',
    publisher: 'Ubiquiti Networks',
    version: '8.1.113',
    licenseType: 'OPEN_SOURCE_MANAGED',
    totalSeats: 50,
    assignedSeats: 18,
    expiryDate: 'Perpetual',
    complianceStatus: 'COMPLIANT',
  },
  {
    licenseId: 'LIC-ZEBRA-DSGN',
    softwareName: 'Zebra CardStudio 2.0 Professional',
    publisher: 'Zebra Technologies',
    version: 'v2.5.4',
    licenseType: 'PER_SEAT',
    totalSeats: 3,
    assignedSeats: 2,
    expiryDate: '2027-12-31',
    complianceStatus: 'COMPLIANT',
  },
  {
    licenseId: 'LIC-CLAMAV-EDR',
    softwareName: 'ClamAV Endpoint Defense & Security Suite',
    publisher: 'Cisco Talos / ClamAV Community',
    version: 'v1.3.1',
    licenseType: 'OPEN_SOURCE_MANAGED',
    totalSeats: 120,
    assignedSeats: 88,
    expiryDate: 'Continuous Signature Updates',
    complianceStatus: 'COMPLIANT',
  },
];
