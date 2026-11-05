export const demoEvent = {
  id: "gebyar-berhadiah-2025",
  title: "Gebyar Hadiah Nusantara",
  description: "Rayakan kebersamaan, bawa pulang hadiah istimewa.",
  date: "18 Juni 2025",
  status: "RUNNING",
} as const;

export const demoPrizes = [
  { name: "Sepeda Listrik", category: "Hadiah utama", quantity: 1, order: 9 },
  {
    name: "Smart TV 55 inci",
    category: "Hadiah utama",
    quantity: 1,
    order: 10,
  },
  {
    name: "Tablet 11 inci",
    category: "Hadiah favorit",
    quantity: 2,
    order: 11,
  },
  {
    name: "Voucher belanja Rp500.000",
    category: "Hadiah hiburan",
    quantity: 20,
    order: 12,
  },
] as const;

export const demoWinners = [
  {
    name: "Andi Pratama",
    coupon: "KU-002847",
    prize: "Smart TV 50 inci",
    time: "19.42",
  },
  {
    name: "Siti Rahmawati",
    coupon: "KU-001193",
    prize: "Sepeda lipat",
    time: "19.37",
  },
  {
    name: "Budi Santoso",
    coupon: "KU-004521",
    prize: "Tablet 10 inci",
    time: "19.31",
  },
  {
    name: "Dewi Anggraini",
    coupon: "KU-000768",
    prize: "Voucher belanja",
    time: "19.26",
  },
] as const;

export const demoEvents = [
  demoEvent,
  {
    id: "apresiasi-pelanggan-2025",
    title: "Apresiasi Pelanggan Setia",
    description: "Undian apresiasi pelanggan semester pertama.",
    date: "28 Juni 2025",
    status: "READY",
  },
  {
    id: "festival-keluarga-2025",
    title: "Festival Keluarga Ceria",
    description: "Perayaan keluarga dengan beragam hadiah menarik.",
    date: "12 Juli 2025",
    status: "DRAFT",
  },
] as const;
