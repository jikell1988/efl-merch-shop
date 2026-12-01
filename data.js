const ADMIN_ROLE_NAME = "Admin";
const DISCORD_WORKER_URL = "https://efl-discord-auth.etienne-k.workers.dev";
const DISCORD_SESSION_STORAGE_KEY = "efl_discord_session_v1";
const AUTH_TOKEN_STORAGE_KEY = "efl_auth_bearer_token_v1";

let authToken = "";
let orderHistory = [];
let isSubmittingOrder = false;

const currentUser = {
  discordName: "Gast_01",
  roles: [],
  nicknames: ["Gast_01"],
  activeNickname: "Gast_01",
  backprintNickname: "",
  backprintLocked: false,
  defaultShirtSize: "L",
  defaultHoodieSize: "L"
};

const PROJECT_PHASES = [
  "Vorbereitung",
  "Bestellphase",
  "Druckerei-Angebot",
  "Preisbestätigung",
  "Produktion",
  "Abgeschlossen"
];

let products = [
  {
    id: "tshirt",
    name: "T-Shirt",
    price: 7.90,
    short: "Community-Shirt mit Front-Nick & Backprint.",
    details: "Robustes, weiches LAN-Shirt.",
    specs: {
      modell: "z. B. Stanley/Stella Creator oder B&C #E190",
      material: "100 % gekämmte, ringgesponnene Bio-Baumwolle",
      gewicht: "180 g/m²",
      passform: "Unisex, normaler Schnitt (Regular Fit)",
      veredelung: "Front-Nickname auf der Brust + gemeinsamer Backprint"
    },
    sizes: ["S", "M", "L", "XL", "XXL"],
    image: "",
    driveImage: ""
  },
  {
    id: "zipper",
    name: "Zipper",
    price: 21.30,
    short: "Zip-Hoodie für lange LAN-Nächte.",
    details: "Bequemer Zip-Hoodie zum Überziehen.",
    specs: {
      modell: "z. B. Heavy Zip-Hoodie (Druckerei-Modell folgt)",
      material: "80 % Baumwolle, 20 % Polyester (innen angeraut)",
      gewicht: "280–320 g/m²",
      passform: "Unisex, bequemer Schnitt mit Metall-Reißverschluss",
      veredelung: "Front-Nickname auf der Brust + großer Backprint"
    },
    sizes: ["S", "M", "L", "XL", "XXL"],
    image: "",
    driveImage: ""
  },
  {
    id: "hoodie",
    name: "Hoodie",
    price: 15.52,
    short: "Schwerer Kapuzenpullover im LAN-Look.",
    details: "Warmer Hoodie mit doppellagiger Kapuze.",
    specs: {
      modell: "z. B. Heavyweight Hoodie (Druckerei-Modell folgt)",
      material: "80 % Baumwolle, 20 % Polyester",
      gewicht: "300–350 g/m²",
      passform: "Unisex, lockerer Schnitt",
      veredelung: "Front-Nickname auf der Brust + großer Backprint"
    },
    sizes: ["S", "M", "L", "XL", "XXL"],
    image: "",
    driveImage: ""
  },
  {
    id: "tasse",
    name: "Tasse",
    price: 16.00,
    short: "Schwarze Keramiktasse mit Nickname.",
    details: "Spülmaschinenfest, 330 ml.",
    specs: {
      modell: "Keramiktasse 330 ml, schwarz matt",
      material: "Steingut / Keramik",
      gewicht: "Fassungsvermögen ca. 330 ml",
      passform: "Standard-Henkelbecher (Höhe ca. 95 mm)",
      veredelung: "LAN-Motiv + persönlicher Nickname (zählt nicht für Backprint)"
    },
    sizes: [],
    image: "",
    driveImage: ""
  }
];

let lanProjects = [
  {
    id: "efl-5",
    imageFolder: "EFL5",
    name: "EFL5",
    requiredRole: "EFL5",
    phase: "Bestellphase",
    schedule: "LAN: 2027 · Sammelbestellung offen",
    description: "Merch-Projekt für EFL5.",
    offeredProductIds: ["tshirt", "zipper", "hoodie", "tasse"],
    productOverrides: {}
  },
  {
    id: "efl-4",
    imageFolder: "efl-4",
    name: "EFL4",
    requiredRole: "EFL4",
    phase: "Bestellphase",
    schedule: "LAN: Herbst 2026 · Bestellschluss folgt",
    description: "Merch-Projekt für EFL4.",
    offeredProductIds: ["tshirt", "zipper", "hoodie", "tasse"],
    productOverrides: {}
  },
  {
    id: "efl-3",
    imageFolder: "EFL3",
    name: "EFL3",
    requiredRole: "EFL3",
    phase: "Abgeschlossen",
    schedule: "LAN: Archiv / Rückblick",
    description: "Merch-Projekt für EFL3.",
    offeredProductIds: ["tshirt", "zipper", "hoodie", "tasse"],
    productOverrides: {}
  },
  {
    id: "sl-2",
    imageFolder: "SL2",
    name: "SL2",
    requiredRole: "SL2",
    phase: "Bestellphase",
    schedule: "Streamer LAN 2027 · Sammelbestellung offen",
    description: "Merch-Projekt für SL2 (Streamer LAN 2027).",
    offeredProductIds: ["tshirt", "zipper", "hoodie", "tasse"],
    productOverrides: {}
  }
];

let currentProject = null;
let adminSelectedProjectId = lanProjects[0].id;
let activeProduct = null;
let lockedConfigurator = false;
let selectedSize = "L";
let cart = [];
let newProjCheckedIds = null;
let activeAdminSubtab = "projects";

const driveFolderFilesCache = {};
const PRODUCT_IMAGE_EXTENSIONS = ["png", "jpg", "jpeg", "webp", "gif"];

function normalizeDriveFolderName(folderVal) {
  const cleaned = String(folderVal || "").trim();
  const key = cleaned.toLowerCase().replace(/[^a-z0-9]+/g, "");
  return (key === "streamerlan2027" || key === "sl2") ? "SL2" : cleaned;
}
