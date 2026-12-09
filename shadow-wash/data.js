window.SHADOW_WASH_DATA = {
  BATCHES: [
    {
      id: "batch-1", num: 1, short: "Activewear", name: "Performance Synthetics & Activewear",
      color: "#38bdf8", dial: "Gentle Wash / Synthetics", temp: "30°C (Cold)", rpm: "600–800 rpm",
      detergentFull: "30 ml Bosch Liquid", detergentLight: "20–25 ml Bosch Liquid",
      softener: "Strictly NO Fabric Softener", noSoftener: true, durationMin: 45,
      summary: "Softeners coat fibers and destroy moisture-wicking, Dri-FIT, and HYPRWicking finishes.",
      combineNote: "Best washed alone; if under 5 items, can safely combine with Batch 2 (Darks Stretch) on Gentle Wash 30°C / 600–800 rpm with ZERO softener—only if all zippers are closed."
    },
    {
      id: "batch-2", num: 2, short: "Darks Delicate", name: "Darks — Stretch, Modal & Graphic Tees",
      color: "#818cf8", dial: "Gentle Wash", temp: "30°C (Cold)", rpm: "600–800 rpm",
      detergentFull: "40 ml Bosch Liquid", detergentLight: "30 ml Bosch Liquid",
      softener: "Skip Fabric Softener", noSoftener: true, durationMin: 45,
      summary: "Protects elastane, Lycra, modal, TENCEL™, and printed graphic decals from pilling and cracking.",
      combineNote: "Can safely absorb Batch 3 (Dark Cottons) if under 5 items, using Batch 2's gentler 30°C / 600–800 rpm setting and no softener. Never mix with denim or zippers."
    },
    {
      id: "batch-3", num: 3, short: "Darks Cotton", name: "Darks — Standard Cotton & Fleece",
      color: "#a78bfa", dial: "Daily Wash / Cottons", temp: "30°C (40°C max)", rpm: "800–1000 rpm",
      detergentFull: "40 ml Bosch Liquid", detergentLight: "30 ml Bosch Liquid",
      softener: "Optional / Skip", noSoftener: false, durationMin: 60,
      summary: "Turn inside out to minimize fleece pilling and preserve deep black dye.",
      combineNote: "If under 5 items, safely combine into Batch 2 (Darks Delicate) on Gentle Wash 30°C / 600–800 rpm."
    },
    {
      id: "batch-4", num: 4, short: "Reds & Earth", name: "Reds, Burgundy & Earth Tones",
      color: "#fb7185", dial: "Daily Wash / Gentle Wash", temp: "30°C (Cold)", rpm: "800 rpm",
      detergentFull: "40 ml Bosch Liquid", detergentLight: "30 ml Bosch Liquid",
      softener: "Skip", noSoftener: false, durationMin: 50,
      summary: "Color-bleed precaution: keep strictly away from whites and light greys to prevent dye transfer.",
      combineNote: "Never mix with Whites or Lights. If urgent and under 5 items, can run with dark cottons (Batch 3) at 30°C cold."
    },
    {
      id: "batch-5", num: 5, short: "Lights & Greys", name: "Lights, Greys & Neutrals",
      color: "#94a3b8", dial: "Gentle Wash / Daily Wash", temp: "30°C (Cold)", rpm: "800 rpm",
      detergentFull: "40 ml Bosch Liquid", detergentLight: "30 ml Bosch Liquid",
      softener: "Skip (when Graphic Tees in load)", noSoftener: true, durationMin: 50,
      summary: "Prevents grey dulling and protects graphic prints on Nike and Superdry tees.",
      combineNote: "Keep away from Reds, Dark Blacks, and Denim. If under 5 items, run a light 30 ml load or Super 30 min cycle."
    },
    {
      id: "batch-6", num: 6, short: "Whites Only", name: "Whites Only",
      color: "#f8fafc", dial: "Daily Wash / Gentle Wash", temp: "30°C (Cold)", rpm: "800 rpm",
      detergentFull: "40 ml Bosch Liquid", detergentLight: "30 ml Bosch Liquid",
      softener: "Skip Fabric Softener", noSoftener: true, durationMin: 50,
      summary: "Wash strictly with whites to prevent greying; protect red decals inside out.",
      combineNote: "NEVER mix with colored or dark clothes. With 2 white tees in closet, use Super 30 min or 30 ml light load when needed."
    },
    {
      id: "batch-7", num: 7, short: "Denim & Cargo", name: "Denim & Heavy Cargo (Separate)",
      color: "#f59e0b", dial: "Jeans", temp: "30°C (Cold)", rpm: "800 rpm",
      detergentFull: "40 ml Bosch Liquid", detergentLight: "30 ml Bosch Liquid",
      softener: "Skip (protects 1–2% elastane)", noSoftener: true, durationMin: 60,
      summary: "Heavy cotton twill & indigo denim bleed dye and abrade delicate fabrics—always wash separately inside out.",
      combineNote: "NEVER wash with modal, loungewear, or light colors. 2–3 heavy bottoms already form a solid Bosch Jeans load."
    }
  ],
  GARMENTS: [
    { code: "JKT-BLK-ADI-STR", batchId: "batch-1", brand: "Adidas", item: "Black Windbreaker (White Sleeve Stripes)", color: "Black", blend: "Shell & Lining: 100% Recycled Polyester", prep: "Zip/close all fasteners; mild detergent only; wash with similar colours; remove promptly.", dryIron: "Shade line-dry (or tumble low); cool iron if needed; do not iron print/badge; no dry clean.", flags: ["no-softener", "zip-closed", "no-iron-print", "remove-promptly"] },
    { code: "BLC-BLK-MTG-SLD", batchId: "batch-1", brand: "Moto Garuda", item: "Sage Riding Balaclava (Black)", color: "Black", blend: "Micro-Nylon / Spandex (HYPRWicking + HeiQ Smart Temp)", prep: "Wash inside a mesh bag; mild detergent; no bleach.", dryIron: "Flat/line dry in shade; no tumble dry; do not iron; no dry clean.", flags: ["no-softener", "mesh-bag", "flat-dry", "do-not-iron"] },
    { code: "SHT-BLK-HM-SLD", batchId: "batch-1", brand: "H&M Move", item: "Black Athletic Shorts (P/N 0995634 6)", color: "Black", blend: "Shell & Pocket: 100% Polyester", prep: "Wash with similar darks; strictly no fabric softener.", dryIron: "Shade line-dry (no tumble dry); low iron; no dry clean.", flags: ["no-softener"] },
    { code: "SHT-BLK-NKE-SPT", batchId: "batch-1", brand: "Nike", item: "Black Dri-FIT Mesh Athletic Shorts", color: "Black", blend: "100% Polyester Dri-FIT mesh with textured panels", prep: "Turn inside out; zip pocket closed; no fabric softener.", dryIron: "Shade line-dry; no tumble dry; do not iron; no dry clean.", flags: ["no-softener", "inside-out", "zip-closed", "do-not-iron"] },
    { code: "JOG-BLK-NKE-SLD", batchId: "batch-1", brand: "Nike", item: "Black Relaxed Track Pants / Joggers", color: "Black", blend: "Body: 78% Polyester, 22% Cotton; Pockets: 100% Polyester", prep: "Wash with like colours; remove immediately; do not let lay on itself when wet.", dryIron: "Shade line-dry (or tumble low); cool iron; no dry clean.", flags: ["no-softener", "remove-promptly"] },

    { code: "BXR-BLK-CK-SLD", batchId: "batch-2", brand: "Calvin Klein", item: "Black Boxer Briefs (NM2443)", color: "Black", blend: "Cotton / Modal Stretch Blend", prep: "Turn inside out; mesh bag recommended for waistband; mild detergent.", dryIron: "Shade line-dry (or tumble low); do not iron; no dry clean.", flags: ["no-softener", "inside-out", "mesh-bag", "do-not-iron"] },
    { code: "ATG-LNG-BTM-1", batchId: "batch-2", brand: "M&S Autograph", item: "Lounge Bottoms (Black #1)", color: "Black", blend: "48% Cotton, 47% Modal, 5% Elastane", prep: "Inside out; tie drawstring loosely; no jeans/zippers in load.", dryIron: "Shade line-dry; warm iron inside out if needed; no dry clean.", flags: ["no-softener", "inside-out", "tie-drawstring"] },
    { code: "ATV-LNG-BTM-2", batchId: "batch-2", brand: "M&S Autograph", item: "Lounge Bottoms (Black #2)", color: "Black", blend: "47% Cotton, 47% Modal, 6% Elastane Lycra", prep: "Inside out; tie drawstring loosely; wash with soft darks.", dryIron: "Shade line-dry; warm iron inside out if needed.", flags: ["no-softener", "inside-out", "tie-drawstring"] },
    { code: "ATG-LNG-TP-1", batchId: "batch-2", brand: "M&S Autograph", item: "Lounge Top (Blue Marl)", color: "Blue Marl", blend: "46% Cotton, 46% Modal, 8% Elastane Lycra", prep: "Inside out to prevent pilling; wash with soft darks/blues.", dryIron: "Shake out immediately; shade line-dry; medium/warm iron on reverse.", flags: ["no-softener", "inside-out", "remove-promptly"] },
    { code: "SHT-NVY-AUT-PRT", batchId: "batch-2", brand: "M&S Autograph", item: "Navy Mix Floral Print Shorts (T07 1267A)", color: "Navy", blend: "62% Cotton, 38% TENCEL™ Lyocell", prep: "Wash inside out with similar dark colours; no bleach.", dryIron: "Shade line-dry (or low tumble dry); warm iron; no dry clean.", flags: ["no-softener", "inside-out"] },
    { code: "TSH-BLK-TH-SLD", batchId: "batch-2", brand: "Tommy Hilfiger", item: "Solid Black T-Shirt", color: "Black", blend: "87% Cotton, 13% Elastolefin", prep: "Wash and dry inside out with like dark colours.", dryIron: "No tumble dry; shade line-dry; low iron if needed; no dry clean.", flags: ["no-softener", "inside-out"] },
    { code: "TSH-BLK-HM-SLD (Slim)", batchId: "batch-2", brand: "H&M", item: "Solid Black Slim Fit T-Shirt (P/N 0570002 2)", color: "Black", blend: "95% Cotton, 5% Elastane", prep: "Wash inside out with similar darks; no bleach.", dryIron: "No tumble dry; shade line-dry; medium iron; dry cleanable.", flags: ["no-softener", "inside-out"] },
    { code: "TSH-BLK-FCK-GRPH", batchId: "batch-2", brand: "FCUK", item: "Black Brand Logo T-Shirt (5210DS)", color: "Black", blend: "95% Cotton, 5% Spandex", prep: "Wash & dry inside out; mild detergent; do not wring.", dryIron: "Flat dry only; warm iron if needed; do not iron decoration.", flags: ["no-softener", "inside-out", "flat-dry", "no-iron-print"] },
    { code: "JOG-BLK-FCK-SLD", batchId: "batch-2", brand: "FCUK", item: "Black/Charcoal Relaxed Bottom (5210DS)", color: "Charcoal", blend: "78% Cotton, 19% Polyester, 3% Spandex", prep: "Wash & dry inside out; mild detergent; do not wring.", dryIron: "Flat dry only; warm iron if needed; do not iron decoration.", flags: ["no-softener", "inside-out", "flat-dry", "no-iron-print"] },
    { code: "TSH-BLK-NKE-GRPH", batchId: "batch-2", brand: "Nike", item: "Black Logo Decal Graphic T-Shirt", color: "Black", blend: "57% Cotton, 43% Polyester", prep: "Inside out; no softeners; remove immediately; don't let lay wet.", dryIron: "Shade line-dry (or tumble low); cool iron; never iron design.", flags: ["no-softener", "inside-out", "no-iron-print", "remove-promptly"] },
    { code: "TSH-BLK-SDR-GRPH (Red)", batchId: "batch-2", brand: "Superdry", item: "Black Red-Graphic T-Shirt (M1010417A)", color: "Black", blend: "100% Cotton", prep: "Wash inside out with similar darks; no bleach.", dryIron: "No tumble dry; line dry; iron low; do not iron print; no dry clean.", flags: ["inside-out", "no-iron-print"] },
    { code: "TSH-BLK-SDR-GRPH (City)", batchId: "batch-2", brand: "Superdry", item: "Core Logo City Graphic T-Shirt (Black)", color: "Black", blend: "100% Cotton", prep: "Wash inside out to protect matte city graphic.", dryIron: "No tumble dry; shade line-dry; cool iron; never iron print.", flags: ["inside-out", "no-iron-print"] },

    { code: "TSH-BLK-HM-SLD (Relaxed)", batchId: "batch-3", brand: "H&M", item: "Relaxed Fit Solid Black T-Shirt", color: "Black", blend: "100% Cotton", prep: "Inside out with similar darks.", dryIron: "No tumble dry; shade line-dry; medium iron; dry cleanable.", flags: ["inside-out"] },
    { code: "JOG-BLK-HM-SLD (Relaxed)", batchId: "batch-3", brand: "H&M", item: "Black Relaxed Fit Bottom (P/N 1012056 8)", color: "Black", blend: "60% Cotton, 40% Polyester", prep: "Inside out to minimize fleece pilling; no bleach.", dryIron: "Shade line-dry (or tumble low); medium iron; dry cleanable.", flags: ["inside-out"] },
    { code: "JOG-BLK-HM-SLD (Regular)", batchId: "batch-3", brand: "H&M", item: "Black Regular Fit Bottom", color: "Black", blend: "73% Cotton, 27% Polyester", prep: "Inside out to minimize pilling; non-chlorine bleach only if needed.", dryIron: "Shade line-dry (or tumble medium); medium iron; dry cleanable.", flags: ["inside-out"] },

    { code: "TSH-RED-MTQ-GRPH", batchId: "batch-4", brand: "Moto Torque", item: "Red Performance Graphic Tee", color: "Red", blend: "100% Cotton (Combed Bio-Wash)", prep: "Wash inside out in cold water with reds/darks; no bleach.", dryIron: "Shade line-dry (or tumble low); do not iron if decorated.", flags: ["inside-out", "no-iron-print", "color-bleed"] },
    { code: "TSH-BRG-HM-SLD", batchId: "batch-4", brand: "H&M", item: "Solid Burgundy/Maroon T-Shirt (P/N 0685816 8)", color: "Burgundy", blend: "100% Cotton", prep: "Wash with similar dark/red colours; non-chlorine bleach only if needed.", dryIron: "No tumble dry; shade line-dry; high iron permitted; dry cleanable.", flags: ["color-bleed"] },
    { code: "TSH-TER-AUT-SLD", batchId: "batch-4", brand: "M&S Autograph", item: "Spice/Terracotta Solid Tee (T28 4960A)", color: "Terracotta", blend: "100% Cotton", prep: "Gentle wash at 30°C with similar colours; no bleach.", dryIron: "Shade line-dry (or medium tumble dry); warm iron; do not iron trim.", flags: ["color-bleed"] },
    { code: "TSH-BRN-HM-SLD", batchId: "batch-4", brand: "H&M", item: "Solid Brown / Tan T-Shirt #1", color: "Brown", blend: "100% Cotton", prep: "Wash with earth tones / similar colours; no bleach.", dryIron: "No tumble dry; shade line-dry; high iron; dry cleanable.", flags: ["color-bleed"] },
    { code: "TSH-BRN-HM-SLD-2", batchId: "batch-4", brand: "H&M", item: "Solid Brown T-Shirt #2 (P/N 0685816 8)", color: "Brown", blend: "100% Cotton", prep: "Wash with earth tones / similar colours; non-chlorine bleach only if needed.", dryIron: "No tumble dry; shade line-dry; high iron; dry cleanable.", flags: ["color-bleed"] },

    { code: "TSH-GRY-NKE-GRPH", batchId: "batch-5", brand: "Nike", item: "Grey Graphic Tee (Footprint of Performance)", color: "Grey", blend: "57% Cotton, 43% Polyester", prep: "Inside out; strictly NO softeners; remove immediately; don't let lay wet.", dryIron: "Shade line-dry (or tumble low); cool iron; do not iron design.", flags: ["no-softener", "inside-out", "no-iron-print", "remove-promptly"] },
    { code: "TSH-GRY-SDR-GRPH", batchId: "batch-5", brand: "Superdry", item: "Grey Marl Tee (Spirit of Adventure, M1010995A)", color: "Grey Marl", blend: "55% Cotton, 45% Polyester", prep: "Wash inside out with similar colours; no bleach.", dryIron: "No tumble dry; line dry; low iron; do not iron print or hem patches.", flags: ["inside-out", "no-iron-print"] },
    { code: "TSH-GRY-HM-SLD", batchId: "batch-5", brand: "H&M", item: "Solid Heather Grey T-Shirt", color: "Heather Grey", blend: "95% Cotton, 5% Viscose", prep: "Wash with light greys/neutrals; non-chlorine bleach only if needed.", dryIron: "No tumble dry; line dry; high iron permitted; dry cleanable.", flags: [] },

    { code: "TSH-WHT-GIV-GRPH", batchId: "batch-6", brand: "Givi", item: "White Red-Logo Decal T-Shirt", color: "White", blend: "100% Cotton", prep: "Inside out to protect red decal; wash strictly with whites.", dryIron: "No tumble dry; line dry; low iron; never iron decal.", flags: ["inside-out", "no-iron-print", "whites-only"] },
    { code: "TSH-WHT-LEV-GRPH", batchId: "batch-6", brand: "Levi's", item: "White Red-Logo Decal T-Shirt", color: "White", blend: "100% Cotton", prep: "Inside out to protect red logo print; wash with whites; no bleach.", dryIron: "Line dry (or tumble low); warm iron on reverse; never iron print.", flags: ["inside-out", "no-iron-print", "whites-only"] },

    { code: "CRG-OLV-SDR", batchId: "batch-7", brand: "Superdry", item: "Olive Green Cargo Pants", color: "Olive", blend: "Shell: 98% Cotton, 2% Elastane; Lining: 100% Cotton", prep: "30°C cold wash inside out with similar colours; designed to fade naturally; zip/button closed.", dryIron: "No tumble dry; line dry; low iron; no dry clean.", flags: ["no-softener", "inside-out", "zip-closed", "color-bleed"] },
    { code: "DNM-LBL-JJ", batchId: "batch-7", brand: "Jack & Jones", item: "Medium/Light Washed Blue Denim Jeans", color: "Light Blue", blend: "82% Cotton, 17% Polyester, 1% Elastane", prep: "Wash inside out separately (color may bleed); close zip & button; max shrinkage 5%.", dryIron: "No bleach; no tumble dry; line dry in shade; warm iron; no dry clean.", flags: ["no-softener", "inside-out", "zip-closed", "color-bleed"] },
    { code: "DNM-DBLU-JJ", batchId: "batch-7", brand: "Jack & Jones", item: "Dark Blue Denim Jeans", color: "Dark Blue", blend: "Cotton / Stretch Denim", prep: "Wash inside out separately (dark indigo bleeds); close zip & button.", dryIron: "No bleach; no tumble dry; line dry in shade; warm iron; no dry clean.", flags: ["no-softener", "inside-out", "zip-closed", "color-bleed"] }
  ]
};
