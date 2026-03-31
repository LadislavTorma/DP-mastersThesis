import { extractImagesFromZip } from "./loadFromFileUtils";

export async function fetchFiles(url: string): Promise<File[]> {
  try {
    const response = await fetch(url, { credentials: "include" });

    if (!response.ok) {
      throw new Error(`HTTP error. status: ${response.status}`);
    }

    const contentType = response.headers.get("content-type") ?? "";
    if (contentType.includes("text/html")) {
      return fetchDirectoryFiles(url);
    }

    const blob = await response.blob();
    const name = url.split("/").pop() || "unknown";
    const file = new File([blob], name, { type: contentType || "unknown" });

    return [file];
  } catch (error) {
    if (error instanceof Error) throw new Error(`Failed to fetch file: ${error.message}`);
    throw new Error("Failed to fetch file: Unknown error");
  }
}

export async function fetchFile(url: string): Promise<File> {
  try {
    const response = await fetch(url, { credentials: "include" });

    if (!response.ok) {
      throw new Error(`HTTP error. status: ${response.status}`);
    }

    const blob = await response.blob();
    const contentType = response.headers.get("content-type") ?? "";
    const name = url.split("/").pop() || "unknown";

    return new File([blob], name, { type: contentType || "unknown" });
  } catch (error) {
    if (error instanceof Error) throw new Error(`Failed to fetch file: ${error.message}`);
    throw new Error("Failed to fetch file: Unknown error");
  }
}

export async function fetchDirectoryFiles(url: string): Promise<File[]> {
  try {
    const response = await fetch(url, { credentials: "include" });
    if (!response.ok) throw new Error(`HTTP error. Status: ${response.status}`);

    const contentType = response.headers.get("content-type") ?? "";

    if (contentType.includes("zip")) {
      const zipBlob = await response.blob();
      const zipFile = new File([zipBlob], "downloaded.zip", { type: "application/zip" });
      return await extractImagesFromZip(zipFile);
    }

    if (contentType.includes("application/json")) {
      const fileUrls = (await response.json()) as string[];
      return await downloadFilesFromUrls(fileUrls);
    }

    if (contentType.includes("text/html")) {
      const htmlText = await response.text();
      const fileUrls = extractFileLinksFromHtml(htmlText, url);
      return await downloadFilesFromUrls(fileUrls);
    }

    throw new Error("Unsupported directory format. Expected ZIP, JSON, or HTML file listing.");
  } catch (error) {
    throw new Error(
      `Failed to fetch directory: ${error instanceof Error ? error.message : "Unknown error"}`
    );
  }
}

function extractFileLinksFromHtml(html: string, baseUrl: string): string[] {
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, "text/html");

  const links = Array.from(doc.querySelectorAll("a"))
    .map((a) => a.getAttribute("href"))
    .filter((href): href is string => !!href && !href.startsWith("..") && !href.startsWith("./.."));

  return links.map((link) => new URL(link, baseUrl).href).slice(0, -1);
}

async function downloadFilesFromUrls(fileUrls: string[]): Promise<File[]> {
  const files: File[] = [];

  for (const fileUrl of fileUrls) {
    try {
      const fetchedFiles = await fetchFiles(fileUrl);
      files.push(...fetchedFiles);
    } catch {
      // Ignore failure of an individual file.
    }
  }

  return files;
}
