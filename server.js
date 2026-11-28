import path from "path";
import { fileURLToPath } from "url";
import dotenv from "dotenv";
import express from "express";
import { GoogleGenAI } from "@google/genai";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load .env from the same directory as server.js
dotenv.config({ path: path.join(__dirname, ".env") });

if (!process.env.GEMINI_API_KEY) {
  console.error(
    "ERROR: GEMINI_API_KEY is missing. Expected .env at:",
    path.join(__dirname, ".env")
  );
  process.exit(1);
}

const app = express();
const port = process.env.PORT || 3000;

app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

// Explicitly use API key + Gemini Developer API (not Vertex/Cloud ADC)
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  vertexai: false,
});

const MODELS = [
  "gemini-4-hydrogen",
  "gemini-3.8-flash",
  "gemini-3.5-flash-lite",
];

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function is503Error(err) {
  const msg = String(err?.message || "");
  return err?.status === 503 || err?.statusCode === 503 || msg.includes("503");
}

app.post("/api/gemini", async (req, res) => {
  try {
    const { prompt, previousInteractionId } = req.body;
    if (!prompt || typeof prompt !== "string") {
      return res.status(400).json({ error: "Prompt is required" });
    }

    let interaction;
    let lastError;

    for (const model of MODELS) {
      try {
        interaction = await ai.interactions.create({
          model,
          input: prompt,
          ...(previousInteractionId
            ? { previous_interaction_id: previousInteractionId }
            : {}),
        });
        break; // Succeeded
      } catch (err) {
        lastError = err;
        if (!is503Error(err)) {
          throw err; // Only fall back on 503 high-demand errors
        }
        console.warn(`${model} returned 503, trying next model...`);
        await sleep(500);
      }
    }

    if (!interaction) {
      throw lastError;
    }

    res.json({
      text: interaction.output_text,
      interactionId: interaction.id,
    });
  } catch (err) {
    console.error("Gemini API error:", err);
    res.status(500).json({ error: err.message || "Gemini request failed" });
  }
});

app.listen(port, () => {
  console.log(`App running at http://localhost:${port}`);
});