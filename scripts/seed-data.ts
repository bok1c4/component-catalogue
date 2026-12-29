// Invented data for a local demo.
export const demoPassword = "demo-password";

export const people = [
  { id: "editor-1", name: "Erika Editor", email: "editor@example.com", role: "editor" },
  { id: "editor-2", name: "Emil Editor", email: "editor2@example.com", role: "editor" },
  { id: "viewer-1", name: "Viktor Viewer", email: "viewer@example.com", role: "viewer" },
] as const;

export const components = [
  { partNumber: "SEN-1001", name: "Temperature sensor T10", category: "sensor", supplyVoltage: 3.3, maxCurrentMa: 5, status: "published", description: "Digital output, −40 to 125 °C." },
  { partNumber: "SEN-1002", name: "Pressure sensor P25", category: "sensor", supplyVoltage: 5, maxCurrentMa: 12, status: "published", description: "Analogue output, up to 25 bar." },
  { partNumber: "SEN-1003", name: "Light sensor L3", category: "sensor", supplyVoltage: 3.3, maxCurrentMa: 2, status: "draft", description: "Measurements not reviewed yet." },
  { partNumber: "CNV-2001", name: "Step-down converter 12-5", category: "converter", supplyVoltage: 12, maxCurrentMa: 3000, status: "published", description: "12 V in, 5 V out." },
  { partNumber: "CNV-2002", name: "Step-up converter 5-24", category: "converter", supplyVoltage: 5, maxCurrentMa: 800, status: "draft", description: "Waiting for thermal test." },
  { partNumber: "CON-3001", name: "Board connector 8-pin", category: "connector", supplyVoltage: 48, maxCurrentMa: 2000, status: "published", description: "2.54 mm pitch, locking." },
  { partNumber: "MCU-4001", name: "Microcontroller M4", category: "microcontroller", supplyVoltage: 3.3, maxCurrentMa: 120, status: "published", description: "32-bit, 512 KB flash." },
] as const;
