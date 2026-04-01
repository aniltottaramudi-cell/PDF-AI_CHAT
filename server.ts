import express from "express";
import { createServer as createViteServer } from "vite";
import path from "path";
import multer from "multer";
import { PDFParse } from "pdf-parse";
import fs from "fs";

async function startServer() {
  const app = express();
  const PORT = 3000;

  // Multer setup for PDF upload
  const upload = multer({ dest: "uploads/" });

  // API route for PDF text extraction
  app.post("/api/extract-pdf", upload.single("pdf"), async (req, res) => {
    try {
      if (!req.file) {
        return res.status(400).json({ error: "No file uploaded" });
      }

      const dataBuffer = fs.readFileSync(req.file.path);
      const parser = new PDFParse({ data: dataBuffer });
      const result = await parser.getText();
      
      // Clean up uploaded file
      fs.unlinkSync(req.file.path);

      res.json({ text: result.text });
    } catch (error) {
      console.error("Error extracting PDF:", error);
      res.status(500).json({ error: "Failed to extract PDF text" });
    }
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*all", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
