export type CatalogUnit = "unit" | "kg" | "g" | "l" | "ml";

export type CatalogItem = {
  name: string;
  unit: CatalogUnit;
  defaultQty: number;
  /** Reference unit price in sen per normalized unit (kg, l, or unit). */
  refUnitSen: number;
  normalizedUnit: "kg" | "l" | "unit";
  source: "Lotus's" | "Mydin" | "Watsons" | "Pasaran MY" | "Dapo Kakmin";
  group:
    | "Bahan Dapo Kakmin"
    | "Dapur & Basah"
    | "Barangan Kering"
    | "Penjagaan Diri & Skincare"
    | "Rumah & Kebersihan";
};

/**
 * Curated Malaysian baseline product & reference price catalog (RM0, zero scraping).
 * Gives instant Day-1 autocomplete & live price comparison before family history builds up.
 */
export const MALAYSIA_CATALOG: readonly CatalogItem[] = [
  // Dapur & Basah (Lotus's / Mydin / Pasaran MY)
  { name: "Ayam Segar", unit: "kg", defaultQty: 1.8, refUnitSen: 890, normalizedUnit: "kg", source: "Lotus's", group: "Dapur & Basah" },
  { name: "Dada Ayam (Boneless)", unit: "kg", defaultQty: 1, refUnitSen: 1590, normalizedUnit: "kg", source: "Lotus's", group: "Dapur & Basah" },
  { name: "Daging Lembu Tempatan", unit: "kg", defaultQty: 1, refUnitSen: 3800, normalizedUnit: "kg", source: "Pasaran MY", group: "Dapur & Basah" },
  { name: "Daging Lembu Import (Frozen)", unit: "kg", defaultQty: 1, refUnitSen: 2290, normalizedUnit: "kg", source: "Mydin", group: "Dapur & Basah" },
  { name: "Ikan Kembung", unit: "kg", defaultQty: 1, refUnitSen: 1550, normalizedUnit: "kg", source: "Lotus's", group: "Dapur & Basah" },
  { name: "Ikan Siakap", unit: "kg", defaultQty: 1, refUnitSen: 1890, normalizedUnit: "kg", source: "Lotus's", group: "Dapur & Basah" },
  { name: "Ikan Selar", unit: "kg", defaultQty: 1, refUnitSen: 1490, normalizedUnit: "kg", source: "Mydin", group: "Dapur & Basah" },
  { name: "Ikan Cencaru", unit: "kg", defaultQty: 1, refUnitSen: 1290, normalizedUnit: "kg", source: "Mydin", group: "Dapur & Basah" },
  { name: "Ikan Salmon Fillet", unit: "kg", defaultQty: 0.5, refUnitSen: 6990, normalizedUnit: "kg", source: "Lotus's", group: "Dapur & Basah" },
  { name: "Udang Segar Sederhana", unit: "kg", defaultQty: 0.5, refUnitSen: 3200, normalizedUnit: "kg", source: "Lotus's", group: "Dapur & Basah" },
  { name: "Sotong Segar", unit: "kg", defaultQty: 0.5, refUnitSen: 2800, normalizedUnit: "kg", source: "Lotus's", group: "Dapur & Basah" },
  { name: "Telur Ayam Gred A (30 biji)", unit: "unit", defaultQty: 1, refUnitSen: 1350, normalizedUnit: "unit", source: "Mydin", group: "Dapur & Basah" },
  { name: "Telur Ayam Gred B (30 biji)", unit: "unit", defaultQty: 1, refUnitSen: 1260, normalizedUnit: "unit", source: "Mydin", group: "Dapur & Basah" },
  { name: "Telur Omega (10 biji)", unit: "unit", defaultQty: 1, refUnitSen: 890, normalizedUnit: "unit", source: "Lotus's", group: "Dapur & Basah" },
  { name: "Susu Segar Farm Fresh", unit: "l", defaultQty: 2, refUnitSen: 790, normalizedUnit: "l", source: "Lotus's", group: "Dapur & Basah" },
  { name: "Susu Full Cream Dutch Lady", unit: "l", defaultQty: 1, refUnitSen: 690, normalizedUnit: "l", source: "Mydin", group: "Dapur & Basah" },
  { name: "Bawang Merah", unit: "kg", defaultQty: 1, refUnitSen: 690, normalizedUnit: "kg", source: "Mydin", group: "Dapur & Basah" },
  { name: "Bawang Besar Holland", unit: "kg", defaultQty: 1, refUnitSen: 490, normalizedUnit: "kg", source: "Lotus's", group: "Dapur & Basah" },
  { name: "Bawang Putih", unit: "kg", defaultQty: 0.5, refUnitSen: 1090, normalizedUnit: "kg", source: "Mydin", group: "Dapur & Basah" },
  { name: "Ubi Kentang", unit: "kg", defaultQty: 1, refUnitSen: 450, normalizedUnit: "kg", source: "Lotus's", group: "Dapur & Basah" },
  { name: "Lobak Merah (Carrot)", unit: "kg", defaultQty: 0.5, refUnitSen: 490, normalizedUnit: "kg", source: "Lotus's", group: "Dapur & Basah" },
  { name: "Tomato", unit: "kg", defaultQty: 0.5, refUnitSen: 650, normalizedUnit: "kg", source: "Lotus's", group: "Dapur & Basah" },
  { name: "Cili Merah", unit: "kg", defaultQty: 0.25, refUnitSen: 1600, normalizedUnit: "kg", source: "Mydin", group: "Dapur & Basah" },
  { name: "Cili Padi", unit: "g", defaultQty: 100, refUnitSen: 2200, normalizedUnit: "kg", source: "Pasaran MY", group: "Dapur & Basah" },
  { name: "Sayur Sawi", unit: "kg", defaultQty: 0.5, refUnitSen: 590, normalizedUnit: "kg", source: "Mydin", group: "Dapur & Basah" },
  { name: "Sayur Kangkung", unit: "kg", defaultQty: 0.5, refUnitSen: 450, normalizedUnit: "kg", source: "Mydin", group: "Dapur & Basah" },
  { name: "Brokoli", unit: "unit", defaultQty: 1, refUnitSen: 490, normalizedUnit: "unit", source: "Lotus's", group: "Dapur & Basah" },
  { name: "Kobis Bulat", unit: "kg", defaultQty: 1, refUnitSen: 390, normalizedUnit: "kg", source: "Lotus's", group: "Dapur & Basah" },
  { name: "Timun", unit: "kg", defaultQty: 0.5, refUnitSen: 420, normalizedUnit: "kg", source: "Mydin", group: "Dapur & Basah" },
  { name: "Halia", unit: "g", defaultQty: 200, refUnitSen: 1190, normalizedUnit: "kg", source: "Mydin", group: "Dapur & Basah" },
  { name: "Serai & Daun Limau", unit: "unit", defaultQty: 1, refUnitSen: 250, normalizedUnit: "unit", source: "Pasaran MY", group: "Dapur & Basah" },
  { name: "Pisang Berangan", unit: "kg", defaultQty: 1, refUnitSen: 650, normalizedUnit: "kg", source: "Lotus's", group: "Dapur & Basah" },
  { name: "Epal Fuji (Pek)", unit: "unit", defaultQty: 1, refUnitSen: 990, normalizedUnit: "unit", source: "Lotus's", group: "Dapur & Basah" },
  { name: "Tembikai Merah", unit: "kg", defaultQty: 2, refUnitSen: 320, normalizedUnit: "kg", source: "Mydin", group: "Dapur & Basah" },
  { name: "Tauhu & Tempe", unit: "unit", defaultQty: 2, refUnitSen: 200, normalizedUnit: "unit", source: "Pasaran MY", group: "Dapur & Basah" },

  // Barangan Kering (Mydin / Lotus's)
  { name: "Beras Basmathi Faiza", unit: "kg", defaultQty: 5, refUnitSen: 858, normalizedUnit: "kg", source: "Mydin", group: "Barangan Kering" },
  { name: "Beras Putih Super Import", unit: "kg", defaultQty: 10, refUnitSen: 389, normalizedUnit: "kg", source: "Mydin", group: "Barangan Kering" },
  { name: "Beras Jasmine Super 5", unit: "kg", defaultQty: 10, refUnitSen: 429, normalizedUnit: "kg", source: "Lotus's", group: "Barangan Kering" },
  { name: "Minyak Masak Seri Murni", unit: "kg", defaultQty: 5, refUnitSen: 618, normalizedUnit: "kg", source: "Mydin", group: "Barangan Kering" },
  { name: "Minyak Masak Saji", unit: "kg", defaultQty: 5, refUnitSen: 615, normalizedUnit: "kg", source: "Lotus's", group: "Barangan Kering" },
  { name: "Minyak Masak Paket 1kg", unit: "kg", defaultQty: 2, refUnitSen: 250, normalizedUnit: "kg", source: "Pasaran MY", group: "Barangan Kering" },
  { name: "Gula Pasir Kasar", unit: "kg", defaultQty: 1, refUnitSen: 285, normalizedUnit: "kg", source: "Mydin", group: "Barangan Kering" },
  { name: "Tepung Gandum Cap Sauh", unit: "kg", defaultQty: 1, refUnitSen: 310, normalizedUnit: "kg", source: "Mydin", group: "Barangan Kering" },
  { name: "Roti Gardenia Original", unit: "unit", defaultQty: 1, refUnitSen: 300, normalizedUnit: "unit", source: "Lotus's", group: "Barangan Kering" },
  { name: "Roti Gardenia Wholemeal", unit: "unit", defaultQty: 1, refUnitSen: 420, normalizedUnit: "unit", source: "Lotus's", group: "Barangan Kering" },
  { name: "Milo Activ-Go", unit: "kg", defaultQty: 2, refUnitSen: 1995, normalizedUnit: "kg", source: "Lotus's", group: "Barangan Kering" },
  { name: "Nescafe Classic Refill", unit: "g", defaultQty: 200, refUnitSen: 9950, normalizedUnit: "kg", source: "Lotus's", group: "Barangan Kering" },
  { name: "Teh Boh Uncang (40s)", unit: "unit", defaultQty: 1, refUnitSen: 890, normalizedUnit: "unit", source: "Mydin", group: "Barangan Kering" },
  { name: "Susu Pekat Manis F&N", unit: "unit", defaultQty: 2, refUnitSen: 360, normalizedUnit: "unit", source: "Mydin", group: "Barangan Kering" },
  { name: "Santan Kotak Kara (200ml)", unit: "unit", defaultQty: 3, refUnitSen: 320, normalizedUnit: "unit", source: "Mydin", group: "Barangan Kering" },
  { name: "Kicap Manis Kipas Udang", unit: "ml", defaultQty: 645, refUnitSen: 1380, normalizedUnit: "l", source: "Mydin", group: "Barangan Kering" },
  { name: "Sos Cili Life / Kimball", unit: "ml", defaultQty: 500, refUnitSen: 1050, normalizedUnit: "l", source: "Lotus's", group: "Barangan Kering" },
  { name: "Sos Tiram Maggi", unit: "g", defaultQty: 500, refUnitSen: 1380, normalizedUnit: "kg", source: "Lotus's", group: "Barangan Kering" },
  { name: "Mi Segera Maggi Kari (5 pek)", unit: "unit", defaultQty: 1, refUnitSen: 590, normalizedUnit: "unit", source: "Mydin", group: "Barangan Kering" },
  { name: "Bihun Jasmine / Faiza", unit: "unit", defaultQty: 1, refUnitSen: 360, normalizedUnit: "unit", source: "Mydin", group: "Barangan Kering" },
  { name: "Spaghetti San Remo", unit: "unit", defaultQty: 1, refUnitSen: 590, normalizedUnit: "unit", source: "Lotus's", group: "Barangan Kering" },
  { name: "Sardin Tin Ayam Brand", unit: "unit", defaultQty: 1, refUnitSen: 890, normalizedUnit: "unit", source: "Lotus's", group: "Barangan Kering" },
  { name: "Ikan Bilis Kopek", unit: "g", defaultQty: 250, refUnitSen: 4400, normalizedUnit: "kg", source: "Mydin", group: "Barangan Kering" },
  { name: "Mentega / Planta", unit: "unit", defaultQty: 1, refUnitSen: 1190, normalizedUnit: "unit", source: "Lotus's", group: "Barangan Kering" },
  { name: "Biskut Cream Crackers Jacob's", unit: "unit", defaultQty: 1, refUnitSen: 1150, normalizedUnit: "unit", source: "Mydin", group: "Barangan Kering" },
  { name: "Oatmeal Quaker", unit: "kg", defaultQty: 0.8, refUnitSen: 1450, normalizedUnit: "kg", source: "Lotus's", group: "Barangan Kering" },
  { name: "Air Mineral Spritzer (Karton)", unit: "unit", defaultQty: 1, refUnitSen: 1490, normalizedUnit: "unit", source: "Mydin", group: "Barangan Kering" },
  { name: "Susu Formula Anak", unit: "kg", defaultQty: 1.6, refUnitSen: 6500, normalizedUnit: "kg", source: "Lotus's", group: "Barangan Kering" },

  // Penjagaan Diri & Skincare (Watsons)
  { name: "Pencuci Muka Cetaphil Gentle", unit: "unit", defaultQty: 1, refUnitSen: 4590, normalizedUnit: "unit", source: "Watsons", group: "Penjagaan Diri & Skincare" },
  { name: "Pencuci Muka Simple Refreshing", unit: "unit", defaultQty: 1, refUnitSen: 2290, normalizedUnit: "unit", source: "Watsons", group: "Penjagaan Diri & Skincare" },
  { name: "Pencuci Muka Safi / Garnier", unit: "unit", defaultQty: 1, refUnitSen: 1690, normalizedUnit: "unit", source: "Watsons", group: "Penjagaan Diri & Skincare" },
  { name: "Pencuci Muka CeraVe Foaming", unit: "unit", defaultQty: 1, refUnitSen: 6490, normalizedUnit: "unit", source: "Watsons", group: "Penjagaan Diri & Skincare" },
  { name: "Sunscreen Biore UV Aqua Rich", unit: "unit", defaultQty: 1, refUnitSen: 3490, normalizedUnit: "unit", source: "Watsons", group: "Penjagaan Diri & Skincare" },
  { name: "Sunscreen Wardah UV Shield", unit: "unit", defaultQty: 1, refUnitSen: 1890, normalizedUnit: "unit", source: "Watsons", group: "Penjagaan Diri & Skincare" },
  { name: "Sunscreen Skintific / 3W Clinic", unit: "unit", defaultQty: 1, refUnitSen: 3290, normalizedUnit: "unit", source: "Watsons", group: "Penjagaan Diri & Skincare" },
  { name: "Pelembap Muka (Moisturizer)", unit: "unit", defaultQty: 1, refUnitSen: 3890, normalizedUnit: "unit", source: "Watsons", group: "Penjagaan Diri & Skincare" },
  { name: "Serum Muka (Niacinamide / Vit C)", unit: "unit", defaultQty: 1, refUnitSen: 4290, normalizedUnit: "unit", source: "Watsons", group: "Penjagaan Diri & Skincare" },
  { name: "Toner Muka Hada Labo", unit: "unit", defaultQty: 1, refUnitSen: 5290, normalizedUnit: "unit", source: "Watsons", group: "Penjagaan Diri & Skincare" },
  { name: "Micellar Water Garnier", unit: "unit", defaultQty: 1, refUnitSen: 2490, normalizedUnit: "unit", source: "Watsons", group: "Penjagaan Diri & Skincare" },
  { name: "Lip Balm Vaseline / Nivea", unit: "unit", defaultQty: 1, refUnitSen: 1490, normalizedUnit: "unit", source: "Watsons", group: "Penjagaan Diri & Skincare" },
  { name: "Losyen Badan Vaseline / Nivea", unit: "unit", defaultQty: 1, refUnitSen: 2190, normalizedUnit: "unit", source: "Watsons", group: "Penjagaan Diri & Skincare" },
  { name: "Sabun Mandi Dettol / Lifebuoy", unit: "l", defaultQty: 1, refUnitSen: 1690, normalizedUnit: "l", source: "Watsons", group: "Penjagaan Diri & Skincare" },
  { name: "Syampu Rambut Head & Shoulders", unit: "unit", defaultQty: 1, refUnitSen: 2490, normalizedUnit: "unit", source: "Watsons", group: "Penjagaan Diri & Skincare" },
  { name: "Syampu Rambut Pantene / Sunsilk", unit: "unit", defaultQty: 1, refUnitSen: 1890, normalizedUnit: "unit", source: "Watsons", group: "Penjagaan Diri & Skincare" },
  { name: "Ubat Gigi Colgate / Darlie", unit: "unit", defaultQty: 1, refUnitSen: 1290, normalizedUnit: "unit", source: "Watsons", group: "Penjagaan Diri & Skincare" },
  { name: "Berus Gigi (Pek)", unit: "unit", defaultQty: 1, refUnitSen: 1190, normalizedUnit: "unit", source: "Watsons", group: "Penjagaan Diri & Skincare" },
  { name: "Deodoran Nivea / Rexona", unit: "unit", defaultQty: 1, refUnitSen: 1390, normalizedUnit: "unit", source: "Watsons", group: "Penjagaan Diri & Skincare" },
  { name: "Tuala Wanita Kotex / Laurier", unit: "unit", defaultQty: 1, refUnitSen: 1190, normalizedUnit: "unit", source: "Watsons", group: "Penjagaan Diri & Skincare" },
  { name: "Kapas Muka (Cotton Pads)", unit: "unit", defaultQty: 1, refUnitSen: 790, normalizedUnit: "unit", source: "Watsons", group: "Penjagaan Diri & Skincare" },
  { name: "Vitamin C / Suplemen", unit: "unit", defaultQty: 1, refUnitSen: 3990, normalizedUnit: "unit", source: "Watsons", group: "Penjagaan Diri & Skincare" },

  // Rumah & Kebersihan (Mydin / Lotus's)
  { name: "Sabun Basuh Baju Top / Dynamo", unit: "kg", defaultQty: 3.6, refUnitSen: 610, normalizedUnit: "kg", source: "Lotus's", group: "Rumah & Kebersihan" },
  { name: "Pelembut Pakaian Downy / Softlan", unit: "l", defaultQty: 1.8, refUnitSen: 890, normalizedUnit: "l", source: "Lotus's", group: "Rumah & Kebersihan" },
  { name: "Sabun Basuh Pinggan Sunlight", unit: "l", defaultQty: 0.9, refUnitSen: 750, normalizedUnit: "l", source: "Mydin", group: "Rumah & Kebersihan" },
  { name: "Pencuci Lantai Dettol / Ajax", unit: "l", defaultQty: 2, refUnitSen: 795, normalizedUnit: "l", source: "Mydin", group: "Rumah & Kebersihan" },
  { name: "Peluntur Clorox", unit: "l", defaultQty: 1, refUnitSen: 650, normalizedUnit: "l", source: "Mydin", group: "Rumah & Kebersihan" },
  { name: "Tisu Muka / Kotak (Pek)", unit: "unit", defaultQty: 1, refUnitSen: 1190, normalizedUnit: "unit", source: "Mydin", group: "Rumah & Kebersihan" },
  { name: "Tisu Dapur (Kitchen Towel)", unit: "unit", defaultQty: 1, refUnitSen: 1290, normalizedUnit: "unit", source: "Lotus's", group: "Rumah & Kebersihan" },
  { name: "Plastik Sampah (Gulung)", unit: "unit", defaultQty: 1, refUnitSen: 590, normalizedUnit: "unit", source: "Mydin", group: "Rumah & Kebersihan" },
  { name: "Lampin Bayi (Diapers)", unit: "unit", defaultQty: 1, refUnitSen: 3290, normalizedUnit: "unit", source: "Lotus's", group: "Rumah & Kebersihan" },
  { name: "Tisu Basah Bayi (Wet Wipes)", unit: "unit", defaultQty: 1, refUnitSen: 1090, normalizedUnit: "unit", source: "Watsons", group: "Rumah & Kebersihan" },

  // Bahan Dapo Kakmin (Rujukan Inventori Dapo Kakmin)
  { name: "Beryls Dark Coin (1kg)", unit: "unit", defaultQty: 1, refUnitSen: 2090, normalizedUnit: "unit", source: "Dapo Kakmin", group: "Bahan Dapo Kakmin" },
  { name: "Beryls Milk Coin (1kg)", unit: "unit", defaultQty: 1, refUnitSen: 1990, normalizedUnit: "unit", source: "Dapo Kakmin", group: "Bahan Dapo Kakmin" },
  { name: "Beryls White Coin (500g)", unit: "unit", defaultQty: 1, refUnitSen: 1150, normalizedUnit: "unit", source: "Dapo Kakmin", group: "Bahan Dapo Kakmin" },
  { name: "Biscoff Chunk (250g)", unit: "unit", defaultQty: 1, refUnitSen: 500, normalizedUnit: "unit", source: "Dapo Kakmin", group: "Bahan Dapo Kakmin" },
  { name: "Biscoff Crumb (750g)", unit: "unit", defaultQty: 1, refUnitSen: 2890, normalizedUnit: "unit", source: "Dapo Kakmin", group: "Bahan Dapo Kakmin" },
  { name: "Box Large (50 pcs)", unit: "unit", defaultQty: 1, refUnitSen: 1699, normalizedUnit: "unit", source: "Dapo Kakmin", group: "Bahan Dapo Kakmin" },
  { name: "Box Small (50 pcs)", unit: "unit", defaultQty: 1, refUnitSen: 992, normalizedUnit: "unit", source: "Dapo Kakmin", group: "Bahan Dapo Kakmin" },
  { name: "Caramel Syrup (623g)", unit: "unit", defaultQty: 1, refUnitSen: 1632, normalizedUnit: "unit", source: "Dapo Kakmin", group: "Bahan Dapo Kakmin" },
  { name: "Cocoa Powder (100g)", unit: "unit", defaultQty: 1, refUnitSen: 250, normalizedUnit: "unit", source: "Dapo Kakmin", group: "Bahan Dapo Kakmin" },
  { name: "Cream Cheese (500g)", unit: "unit", defaultQty: 1, refUnitSen: 1795, normalizedUnit: "unit", source: "Dapo Kakmin", group: "Bahan Dapo Kakmin" },
  { name: "Essen Vanilla (25g)", unit: "unit", defaultQty: 1, refUnitSen: 95, normalizedUnit: "unit", source: "Dapo Kakmin", group: "Bahan Dapo Kakmin" },
  { name: "Feuilloutine Crumb (1kg)", unit: "kg", defaultQty: 1, refUnitSen: 2600, normalizedUnit: "kg", source: "Dapo Kakmin", group: "Bahan Dapo Kakmin" },
  { name: "Fresh Milk (1L)", unit: "l", defaultQty: 1, refUnitSen: 499, normalizedUnit: "l", source: "Dapo Kakmin", group: "Bahan Dapo Kakmin" },
  { name: "Gula Kastor (1kg)", unit: "kg", defaultQty: 1, refUnitSen: 480, normalizedUnit: "kg", source: "Dapo Kakmin", group: "Bahan Dapo Kakmin" },
  { name: "Hazelnut Drizzle Sauce (500g)", unit: "unit", defaultQty: 1, refUnitSen: 2349, normalizedUnit: "unit", source: "Dapo Kakmin", group: "Bahan Dapo Kakmin" },
  { name: "Hazelnut Nibs (500g)", unit: "unit", defaultQty: 1, refUnitSen: 2889, normalizedUnit: "unit", source: "Dapo Kakmin", group: "Bahan Dapo Kakmin" },
  { name: "Ice Cream Spoon (200 pcs)", unit: "unit", defaultQty: 1, refUnitSen: 475, normalizedUnit: "unit", source: "Dapo Kakmin", group: "Bahan Dapo Kakmin" },
  { name: "Kuning Telur / Egg (10 biji)", unit: "unit", defaultQty: 1, refUnitSen: 800, normalizedUnit: "unit", source: "Dapo Kakmin", group: "Bahan Dapo Kakmin" },
  { name: "Marie Chunk & Crumb (420g)", unit: "unit", defaultQty: 1, refUnitSen: 531, normalizedUnit: "unit", source: "Dapo Kakmin", group: "Bahan Dapo Kakmin" },
  { name: "Mascarpone Cheese (500g)", unit: "unit", defaultQty: 1, refUnitSen: 1795, normalizedUnit: "unit", source: "Dapo Kakmin", group: "Bahan Dapo Kakmin" },
  { name: "MD PP Singlet Bag (80 pcs)", unit: "unit", defaultQty: 1, refUnitSen: 950, normalizedUnit: "unit", source: "Dapo Kakmin", group: "Bahan Dapo Kakmin" },
  { name: "Minyak Jagung (500g)", unit: "unit", defaultQty: 1, refUnitSen: 900, normalizedUnit: "unit", source: "Dapo Kakmin", group: "Bahan Dapo Kakmin" },
  { name: "Nilla Wafer (1kg)", unit: "kg", defaultQty: 1, refUnitSen: 1573, normalizedUnit: "kg", source: "Dapo Kakmin", group: "Bahan Dapo Kakmin" },
  { name: "Sticker Dapo Kakmin (500 pcs)", unit: "unit", defaultQty: 1, refUnitSen: 735, normalizedUnit: "unit", source: "Dapo Kakmin", group: "Bahan Dapo Kakmin" },
  { name: "Tepung Custard (500g)", unit: "unit", defaultQty: 1, refUnitSen: 275, normalizedUnit: "unit", source: "Dapo Kakmin", group: "Bahan Dapo Kakmin" },
  { name: "Whipping Cream 1030 (1L)", unit: "l", defaultQty: 1, refUnitSen: 1250, normalizedUnit: "l", source: "Dapo Kakmin", group: "Bahan Dapo Kakmin" },
  { name: "Whipping Cream V (1L)", unit: "l", defaultQty: 1, refUnitSen: 1150, normalizedUnit: "l", source: "Dapo Kakmin", group: "Bahan Dapo Kakmin" },
];

export type PriceHistoryRef = {
  /** Source shopping item id; lets a purchased item skip comparing against its own history row. */
  item_id?: string;
  name: string;
  merchant: string;
  occurred_on: string;
  unit_price_sen: number;
  normalized_unit: string;
};

export type PriceComparisonLine = {
  kind: "lower" | "higher" | "same";
  sourceLabel: string;
  refUnitSen: number;
  normalizedUnit: string;
  pctDiff: number;
  totalDiffSen: number;
};

export function normalizeToBase(quantity: number, unit: string): { qty: number; base: "kg" | "l" | "unit" } {
  if (unit === "g") return { qty: quantity / 1000, base: "kg" };
  if (unit === "kg") return { qty: quantity, base: "kg" };
  if (unit === "ml") return { qty: quantity / 1000, base: "l" };
  if (unit === "l") return { qty: quantity, base: "l" };
  return { qty: quantity, base: "unit" };
}

export function parseMyrDraftToSen(raw: string): number | null {
  const s = raw.trim();
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(s)) return null;
  const [w, f = ""] = s.split(".");
  const val = Number(w) * 100 + Number(f.padEnd(2, "0"));
  return val > 0 ? val : null;
}

/**
 * Live as-you-type price comparison against:
 * 1) Family's own latest recorded price history ([merchant]) - primary when available
 * 2) Built-in Malaysian market reference catalog (Lotus's / Mydin / Watsons) - fallback
 */
export function computeLivePriceInsights(opts: {
  itemName: string;
  quantity: number;
  unit: string;
  lineTotalSen: number;
  history: readonly PriceHistoryRef[];
  /** Exclude this item's own history row (already-purchased items). */
  excludeItemId?: string;
}): {
  unitPriceSen: number;
  normalizedUnit: "kg" | "l" | "unit";
  comparisons: PriceComparisonLine[];
} | null {
  const { itemName, quantity, unit, lineTotalSen, excludeItemId } = opts;
  const history = excludeItemId
    ? opts.history.filter((h) => h.item_id !== excludeItemId)
    : opts.history;
  if (!Number.isFinite(quantity) || quantity <= 0 || lineTotalSen <= 0) return null;
  const norm = normalizeToBase(quantity, unit);
  if (norm.qty <= 0) return null;

  const unitPriceSen = Math.round(lineTotalSen / norm.qty);
  const needle = itemName.trim().toLowerCase();
  const comparisons: PriceComparisonLine[] = [];

  function buildLine(refUnitSen: number, sourceLabel: string): PriceComparisonLine {
    const expectedTotalSen = Math.round(refUnitSen * norm.qty);
    const totalDiffSen = Math.abs(expectedTotalSen - lineTotalSen);
    const pctDiff = refUnitSen > 0 ? Math.abs(((unitPriceSen - refUnitSen) / refUnitSen) * 100) : 0;
    const kind: PriceComparisonLine["kind"] =
      unitPriceSen < refUnitSen - 1 ? "lower" : unitPriceSen > refUnitSen + 1 ? "higher" : "same";
    return {
      kind,
      sourceLabel,
      refUnitSen,
      normalizedUnit: norm.base,
      pctDiff,
      totalDiffSen,
    };
  }

  // 1) Family's own latest price history match (takes priority: comparisons[0] is the primary reference)
  const histMatch =
    history.find(
      (h) =>
        h.normalized_unit === norm.base &&
        (h.name.trim().toLowerCase() === needle ||
          needle.includes(h.name.trim().toLowerCase()) ||
          h.name.trim().toLowerCase().includes(needle)),
    ) ?? null;
  if (histMatch && needle.length >= 3 && histMatch.unit_price_sen > 0) {
    comparisons.push(buildLine(histMatch.unit_price_sen, histMatch.merchant || "Belian lepas"));
  }

  // 2) Curated Malaysian reference catalog match (exact or substring)
  const catMatch =
    MALAYSIA_CATALOG.find(
      (c) =>
        c.normalizedUnit === norm.base &&
        (c.name.toLowerCase() === needle ||
          needle.includes(c.name.toLowerCase()) ||
          c.name.toLowerCase().includes(needle)),
    ) ?? null;
  if (catMatch && needle.length >= 3) {
    comparisons.push(buildLine(catMatch.refUnitSen, `Rujukan ${catMatch.source}`));
  }

  return { unitPriceSen, normalizedUnit: norm.base, comparisons };
}
