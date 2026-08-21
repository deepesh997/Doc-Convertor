export interface SampleMarkdown {
  name: string;
  filename: string;
  category: string;
  sourceType: 'markdown' | 'docx' | 'pdf';
  content: string;
}

export const SAMPLE_MARKDOWN_FILES: SampleMarkdown[] = [
  {
    name: 'Project Proposal & Technical Spec',
    filename: 'cloud_proposal.md',
    category: 'Markdown Source',
    sourceType: 'markdown',
    content: `# Cloud Migration & AI Operations Proposal

**Document Type:** Technical Proposal & Specification  
**Date:** July 2026  
**Status:** Approved for Implementation

---

## Executive Summary

This document outlines the strategic initiative to modernize infrastructure by migrating legacy web services to serverless cloud runtimes integrated with Gemini AI models.

> "Modernizing core infrastructure reduces operational overhead by 42% while enabling real-time generative capabilities across customer touchpoints."

---

## Objectives & Key Results (OKRs)

1. **Infrastructure Modernization**
   - [x] Provision high-performance autoscaling containers
   - [x] Configure SSL/TLS end-to-end security
   - [ ] Achieve 99.99% uptime benchmark

2. **Automated Document Workflows**
   - [x] Standardize Markdown-to-Word conversion engines
   - [x] Implement real-time document styling templates

---

## Technical Architecture Overview

The system processes Markdown documents through an AST tokenizer and builds native OOXML (.docx) structures.

\`\`\`typescript
interface DocumentConversionJob {
  sourceId: string;
  format: 'docx' | 'pdf' | 'md';
  theme: {
    fontFamily: 'Calibri' | 'Arial' | 'Times New Roman';
    primaryColor: string;
    includeHeader: boolean;
  };
}

async function processConversion(job: DocumentConversionJob): Promise<Blob> {
  console.log(\`Processing document: \${job.sourceId}\`);
  return await convertMarkdownToDocx(job.sourceId, job.theme);
}
\`\`\`

---

## Performance Comparison Metrics

| Metric | Legacy Pipeline | Modernized Pipeline | Improvement |
| :--- | :--- | :--- | :--- |
| **Conversion Time** | 4.2 seconds | 0.3 seconds | **14x Faster** |
| **Memory Footprint** | 512 MB | 64 MB | **87.5% Lower** |
| **Formatting Accuracy** | 82% | 99.8% | **+17.8%** |

---

## Recommended Next Steps

1. Export team guidelines in \`.docx\` and \`.pdf\` format for executive distribution.
2. Configure custom typography presets and footer references.
3. Review security and compliance requirements at [Cloud Architecture Docs](https://cloud.google.com).
`,
  },
  {
    name: 'Imported Word Document (.docx)',
    filename: 'quarterly_business_review.docx',
    category: 'Word (.docx) ➔ Markdown',
    sourceType: 'docx',
    content: `# Quarterly Business Review & Strategic Roadmap

**Source:** Imported Microsoft Word Document (.docx)  
**Period:** Q3 2026 Comprehensive Evaluation

---

## 1. Business Highlights & Key Milestones

The previous quarter exceeded operational milestones across digital education and automated developer tools.

### Key Performance Indicators (KPIs)
- **Active Learners & Engineers:** 142,500 active users (+34% QoQ)
- **Document Processing Volume:** 1.8M documents converted across MD, DOCX, and PDF
- **Platform Availability:** 99.98% uptime maintained across global edge regions

---

## 2. Product Roadmap & Deliverables

| Deliverable | Target Date | Lead Engineer | Status |
| :--- | :--- | :--- | :--- |
| **Bidirectional DOCX ⇄ MD Engine** | August 2026 | Platform Team | **Completed** |
| **PDF Extraction & Layout Reconstruction** | August 2026 | Document Lab | **Completed** |
| **Batch Folder Recursive Downloader** | August 2026 | Platform Team | **Completed** |
| **Enterprise Template Customizer** | September 2026 | UI/UX Team | In Progress |

---

## 3. Action Items & Next Steps

1. Standardize internal technical documentation into Markdown format for Git version control.
2. Distribute executive briefing summaries via formatted Word and PDF files.
3. Schedule next review session for October 2026.
`,
  },
  {
    name: 'Imported PDF Document (.pdf)',
    filename: 'research_whitepaper.pdf',
    category: 'PDF (.pdf) ➔ Markdown',
    sourceType: 'pdf',
    content: `# Modernizing Document Engineering: From PDF & DOCX to Markdown

**Source:** Extracted from Research Whitepaper (.pdf)  
**Published:** August 2026

---

## Abstract

As technical teams transition toward docs-as-code workflows, the need to seamlessly bridge legacy binary formats (Microsoft Word \`.docx\` and Adobe \`.pdf\`) with lightweight markup languages (\`Markdown\`) has become paramount. This paper presents an architectural framework for real-time, client-side bidirectional conversion.

---

## 1. Introduction & Problem Statement

Engineering teams frequently encounter documentation silos:
- Marketing and legal departments produce **.docx** documents.
- Compliance and external reports circulate as **.pdf** files.
- Developers and engineers operate primarily in **.md** within version control repositories.

\`\`\`
[Word .docx]  ──(Mammoth & Turndown)──>  [Markdown .md]  ──(Docx & jsPDF)──>  [.docx / .pdf]
[PDF .pdf]    ──(PDF.js Layout AST)───>  [Markdown .md]
\`\`\`

---

## 2. Advantages of Client-Side Processing

- **Zero Data Ingress/Egress:** Sensitive corporate documents never leave the client's browser sandbox.
- **Instantaneous Feedback:** Latency is reduced from seconds over network round-trips to sub-100ms local execution.
- **Full Formatting Fidelity:** Preserves headings, bold/italic typography, nested lists, and structured tabular data.

---

## 3. Conclusion & Takeaways

By unifying Word, PDF, and Markdown conversion into an accessible browser-based suite with customizable formatting, organizations eliminate friction in documentation lifecycles.
`,
  },
  {
    name: 'Automation Architecture & Workflow',
    filename: 'automation_architecture.md',
    category: 'System Architecture (with Mermaid)',
    sourceType: 'markdown',
    content: `# Enterprise Automation Architecture & Flow

**Document:** System Integration & Workflow Diagram  
**Status:** Approved for Implementation

---

## 1. Executive Summary

This specification outlines the scheduled automation workflow for multi-channel campaign dispatch, PostgreSQL data normalization, and central execution logging.

---

## 2. System Architecture Flowchart

Below is the automated sequence executed daily by the integration pipeline:

\`\`\`mermaid
graph TD
  ST[Schedule Trigger: 8:00 AM Daily] --> CC[Create WhatsApp Campaigns on Horizon]
  CC --> MC[Merge & Extract Campaign IDs]
  MC --> DB[(Orion Database - PostgreSQL)]
  DB --> FD[Filter & Normalize Data]
  FD --> SW{Switch: Channel Routing}

  SW -->|whatsapp_and_email| WE_W[WhatsApp Flow]
  SW -->|whatsapp_and_email| WE_E[Email Flow]
  SW -->|email| E_E[Email Flow]
  SW -->|whatsapp| W_W[WhatsApp Flow]

  WE_W --> HorizonAPI[Horizon WhatsApp API]
  W_W --> HorizonAPI
  WE_E --> GmailAPI[Gmail API]
  E_E --> GmailAPI

  HorizonAPI --> Sheets[(Google Sheets: Whatsapp Update)]
  GmailAPI --> Sheets2[(Google Sheets: Email Update)]
\`\`\`

---

## 3. Data Fetching & Processing Nodes

1. **Schedule Trigger**: Fires automatically at \`8:00 AM\` UTC daily.
2. **Execute SQL Query** (\`PostgreSQL\`): Queries eligible trainee records based on campaign ID filters.
3. **Filter Data**: Removes duplicates and normalizes \`communication_channel\` and \`learning_plan_status\` fields.
4. **Centralized Logging**: Logs dispatch statuses to Google Sheets workbook with tabs \`Whatsapp Update\` and \`Email Update\`.

---

## 4. Execution Metrics

| Node Name | Average Latency | Success SLA |
| :--- | :--- | :--- |
| **Trigger & DB Extraction** | 120ms | 99.9% |
| **Data Filter & Normalizer** | 45ms | 100% |
| **Horizon WhatsApp API** | 350ms | 99.5% |
| **Google Sheets Logging** | 210ms | 99.8% |
`,
  },
  {
    name: 'Meeting Minutes & Action Items',
    filename: 'weekly_sync_notes.md',
    category: 'Markdown Source',
    sourceType: 'markdown',
    content: `# Product Engineering Weekly Sync

**Date:** August 2026  
**Attendees:** Sarah Chen (Product Lead), Alex Rivera (Engineering), Jordan Lee (Design)

---

## Key Discussion Topics

### 1. Universal Document Converter Launch
We finalized the multi-format pipeline allowing users to:
- Convert **Word (.docx)** directly to clean **Markdown (.md)**
- Convert **PDF (.pdf)** directly to structured **Markdown (.md)**
- Convert **Markdown (.md)** to formatted **Word (.docx)** and **PDF (.pdf)**

### 2. Branding & Styling Updates
- Consolidated branding to a single running footer with verified link.
- Implemented full typography and margin customization controls.

---

## Action Items & Ownership

- [x] **Engineering:** Integrate Mammoth and PDF.js text extractors.
- [x] **Design:** Create intuitive format badges and multi-format batch downloaders.
- [x] **QA:** Verify folder recursive uploads and ZIP bundles.
`,
  },
  {
    name: 'API Reference & Integration Guide',
    filename: 'api_reference_manual.md',
    category: 'Developer API Docs',
    sourceType: 'markdown',
    content: `# REST API & Document Webhooks Specification

**API Version:** v2.4 (Stable)  
**Authentication:** Bearer JWT Token  
**Base URL:** \`https://api.tayanaacademy.com/v2\`

---

## 1. Authentication Header

All API requests must include the authorization token in the request header:

\`\`\`http
Authorization: Bearer <YOUR_API_SECRET_KEY>
Content-Type: application/json
\`\`\`

---

## 2. Endpoints Summary

### \`POST /documents/convert\`
Converts raw Markdown text or uploaded binary files into target formats.

| Parameter | Type | Required | Description |
| :--- | :--- | :--- | :--- |
| \`sourceFormat\` | string | Yes | \`md\` \\| \`docx\` \\| \`pdf\` |
| \`targetFormat\` | string | Yes | \`docx\` \\| \`pdf\` \\| \`md\` |
| \`themePreset\` | string | No | \`modern_slate\` \\| \`classic_navy\` |

---

## 3. Response Structure

\`\`\`json
{
  "status": "success",
  "documentId": "doc_8f912a7c4",
  "downloadUrl": "https://cdn.tayanaacademy.com/exports/doc_8f912a7c4.docx",
  "expiresInSeconds": 3600
}
\`\`\`
`,
  },
];

