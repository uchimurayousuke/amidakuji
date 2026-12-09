(function () {
  "use strict";

  var MARU_TOKENS = {
    "〇": true, "○": true, "◯": true, "◎": true, "⭕": true,
    "O": true, "Ｏ": true, "0": false, "マル": true, "まる": true,
    "TRUE": true, "YES": true, "Y": true, "正解": true, "正": true
  };

  var BATU_TOKENS = {
    "×": true, "✕": true, "✖": true, "❌": true,
    "X": true, "Ｘ": true, "バツ": true, "ばつ": true, "ペケ": true,
    "FALSE": true, "NO": true, "N": true, "不正解": true, "誤": true
  };

  function cleanTokenKey(val) {
    return String(val == null ? "" : val)
      .replace(/[\s\u3000]+/g, "")
      .toUpperCase();
  }

  function isAnswerToken(val) {
    var k = cleanTokenKey(val);
    return !!(MARU_TOKENS[k] || BATU_TOKENS[k]);
  }

  function normalizeAnswer(val) {
    var k = cleanTokenKey(val);
    if (BATU_TOKENS[k]) return "×";
    return "〇";
  }

  function normalizeLineText(val) {
    return String(val == null ? "" : val).replace(/\r?\n/g, " ").trim();
  }

  // --- Byte & ZIP Helpers ---
  function readU16LE(u8, off) {
    return u8[off] | (u8[off + 1] << 8);
  }

  function readU32LE(u8, off) {
    return (u8[off] | (u8[off + 1] << 8) | (u8[off + 2] << 16) | (u8[off + 3] << 24)) >>> 0;
  }

  function writeU16LE(arr, off, val) {
    arr[off] = val & 0xff;
    arr[off + 1] = (val >>> 8) & 0xff;
  }

  function writeU32LE(arr, off, val) {
    arr[off] = val & 0xff;
    arr[off + 1] = (val >>> 8) & 0xff;
    arr[off + 2] = (val >>> 16) & 0xff;
    arr[off + 3] = (val >>> 24) & 0xff;
  }

  var utf8Decoder = new TextDecoder("utf-8");
  var utf8Encoder = new TextEncoder();

  function parseZipDirectory(u8) {
    var minOff = Math.max(0, u8.length - 65557);
    var eocdOff = -1;
    for (var i = u8.length - 22; i >= minOff; i--) {
      if (u8[i] === 0x50 && u8[i + 1] === 0x4b && u8[i + 2] === 0x05 && u8[i + 3] === 0x06) {
        var commentLen = readU16LE(u8, i + 20);
        if (i + 22 + commentLen === u8.length) {
          eocdOff = i;
          break;
        }
        if (eocdOff === -1) eocdOff = i;
      }
    }
    if (eocdOff < 0) {
      throw new Error("有効な .xlsx (ZIP) ファイルではありません。");
    }

    var totalEntries = readU16LE(u8, eocdOff + 10);
    var cdSize = readU32LE(u8, eocdOff + 12);
    var cdOffset = readU32LE(u8, eocdOff + 16);
    var cdEnd = Math.min(u8.length, cdOffset + cdSize);

    var entries = {};
    var pos = cdOffset;
    for (var idx = 0; idx < totalEntries && pos + 46 <= cdEnd; idx++) {
      if (readU32LE(u8, pos) !== 0x02014b50) break;
      var method = readU16LE(u8, pos + 10);
      var compressedSize = readU32LE(u8, pos + 20);
      var uncompressedSize = readU32LE(u8, pos + 24);
      var nameLen = readU16LE(u8, pos + 28);
      var extraLen = readU16LE(u8, pos + 30);
      var commentLenCd = readU16LE(u8, pos + 32);
      var localOffset = readU32LE(u8, pos + 42);

      var nameStart = pos + 46;
      var nameBytes = u8.subarray(nameStart, nameStart + nameLen);
      var name = utf8Decoder.decode(nameBytes).replace(/\\/g, "/").replace(/^\/+/, "");

      entries[name] = {
        name: name,
        method: method,
        compressedSize: compressedSize,
        uncompressedSize: uncompressedSize,
        localOffset: localOffset
      };
      pos = nameStart + nameLen + extraLen + commentLenCd;
    }

    return entries;
  }

  function readZipEntryBytes(u8, entry) {
    if (!entry) return Promise.resolve(null);
    var off = entry.localOffset;
    if (off + 30 > u8.length || readU32LE(u8, off) !== 0x04034b50) {
      return Promise.reject(new Error("ZIPエントリの読み込みに失敗しました: " + entry.name));
    }
    var localNameLen = readU16LE(u8, off + 26);
    var localExtraLen = readU16LE(u8, off + 28);
    var dataStart = off + 30 + localNameLen + localExtraLen;
    var dataEnd = dataStart + entry.compressedSize;
    if (dataEnd > u8.length) {
      return Promise.reject(new Error("ZIPデータが破損しています: " + entry.name));
    }
    var payload = u8.subarray(dataStart, dataEnd);

    if (entry.method === 0) {
      return Promise.resolve(payload);
    }
    if (entry.method === 8) {
      if (typeof DecompressionStream !== "function") {
        return Promise.reject(new Error("このブラウザは .xlsx の解凍（DecompressionStream）に対応していません。CSV形式でお試しください。"));
      }
      var stream = new Blob([payload]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
      return new Response(stream).arrayBuffer().then(function (ab) {
        return new Uint8Array(ab);
      });
    }
    return Promise.reject(new Error("未対応のZIP圧縮方式です (" + entry.method + "): " + entry.name));
  }

  function readZipEntryText(u8, entry) {
    if (!entry) return Promise.resolve(null);
    return readZipEntryBytes(u8, entry).then(function (bytes) {
      return bytes ? utf8Decoder.decode(bytes) : null;
    });
  }

  // --- XML Helpers (with Japanese Excel <rPh> ruby exclusion) ---
  function parseXml(xmlText) {
    var parser = new DOMParser();
    var doc = parser.parseFromString(xmlText, "application/xml");
    var err = doc.getElementsByTagName("parsererror");
    if (err && err.length > 0) {
      throw new Error("Excel内部XMLの解析に失敗しました。");
    }
    return doc;
  }

  function byLocalName(parent, localName) {
    if (!parent) return [];
    if (typeof parent.getElementsByTagNameNS === "function") {
      var list = parent.getElementsByTagNameNS("*", localName);
      if (list && list.length > 0) return list;
    }
    return parent.getElementsByTagName(localName);
  }

  function extractTextWithoutPhonetic(containerEl) {
    if (!containerEl) return "";
    var out = [];
    var children = containerEl.childNodes;
    for (var i = 0; i < children.length; i++) {
      var node = children[i];
      if (node.nodeType !== 1) continue;
      var ln = node.localName || node.nodeName;
      if (ln === "rPh" || ln === "phoneticPr") {
        continue;
      }
      if (ln === "t") {
        out.push(node.textContent || "");
      } else if (ln === "r") {
        var rChildren = node.childNodes;
        for (var j = 0; j < rChildren.length; j++) {
          var rc = rChildren[j];
          if (rc.nodeType === 1 && (rc.localName || rc.nodeName) === "t") {
            out.push(rc.textContent || "");
          }
        }
      }
    }
    return out.join("");
  }

  function colRefToIndex(refStr) {
    if (!refStr) return -1;
    var m = /^([A-Za-z]+)/.exec(String(refStr).trim());
    if (!m) return -1;
    var letters = m[1].toUpperCase();
    var col = 0;
    for (var i = 0; i < letters.length; i++) {
      col = col * 26 + (letters.charCodeAt(i) - 64);
    }
    return col - 1;
  }

  function resolveSheetTarget(target) {
    var clean = String(target || "").replace(/\\/g, "/");
    if (clean.charAt(0) === "/") {
      return clean.replace(/^\/+/, "");
    }
    if (clean.indexOf("xl/") === 0) return clean;
    return ("xl/" + clean).replace(/\/+/g, "/");
  }

  function parseSharedStrings(xmlText) {
    if (!xmlText) return [];
    var doc = parseXml(xmlText);
    var sis = byLocalName(doc, "si");
    var list = [];
    for (var i = 0; i < sis.length; i++) {
      list.push(extractTextWithoutPhonetic(sis[i]));
    }
    return list;
  }

  function parseSheetRows(xmlText, sharedStrings) {
    var doc = parseXml(xmlText);
    var rowEls = byLocalName(doc, "row");
    var rows = [];

    for (var r = 0; r < rowEls.length; r++) {
      var rowEl = rowEls[r];
      var cellEls = byLocalName(rowEl, "c");
      var rowArr = [];
      var fallbackCol = 0;

      for (var c = 0; c < cellEls.length; c++) {
        var cellEl = cellEls[c];
        var refCol = colRefToIndex(cellEl.getAttribute("r"));
        var colIdx = refCol >= 0 ? refCol : fallbackCol;
        fallbackCol = colIdx + 1;

        var cellType = cellEl.getAttribute("t") || "";
        var value = "";

        if (cellType === "inlineStr") {
          var isEls = byLocalName(cellEl, "is");
          if (isEls.length > 0) {
            value = extractTextWithoutPhonetic(isEls[0]);
          }
        } else {
          var vEls = byLocalName(cellEl, "v");
          var rawV = vEls.length > 0 ? (vEls[0].textContent || "") : "";
          if (cellType === "s") {
            var sIdx = parseInt(rawV, 10);
            value = (!isNaN(sIdx) && sIdx >= 0 && sIdx < sharedStrings.length) ? sharedStrings[sIdx] : "";
          } else if (cellType === "b") {
            value = rawV === "1" ? "TRUE" : "FALSE";
          } else {
            value = rawV;
          }
        }

        while (rowArr.length <= colIdx) rowArr.push("");
        rowArr[colIdx] = normalizeLineText(value);
      }

      rows.push(rowArr);
    }

    return rows;
  }

  // --- CSV / TSV Helpers ---
  function decodeCsvBytes(u8) {
    if (u8.length >= 3 && u8[0] === 0xef && u8[1] === 0xbb && u8[2] === 0xbf) {
      return utf8Decoder.decode(u8.subarray(3));
    }
    try {
      return new TextDecoder("utf-8", { fatal: true }).decode(u8);
    } catch (e) {
      try {
        return new TextDecoder("shift_jis").decode(u8);
      } catch (e2) {
        return utf8Decoder.decode(u8);
      }
    }
  }

  function detectCsvDelimiter(text, fileName) {
    if (/\.tsv$/i.test(fileName || "")) return "\t";
    var sample = text.split(/\r?\n/).slice(0, 5).join("\n");
    var tabs = (sample.match(/\t/g) || []).length;
    var commas = (sample.match(/,/g) || []).length;
    return tabs > commas ? "\t" : ",";
  }

  function parseDelimitedText(text, delimiter) {
    var rows = [];
    var row = [];
    var field = "";
    var inQuotes = false;

    for (var i = 0; i < text.length; i++) {
      var ch = text.charAt(i);
      if (inQuotes) {
        if (ch === '"') {
          if (i + 1 < text.length && text.charAt(i + 1) === '"') {
            field += '"';
            i += 1;
          } else {
            inQuotes = false;
          }
        } else {
          field += ch;
        }
      } else {
        if (ch === '"') {
          inQuotes = true;
        } else if (ch === delimiter) {
          row.push(normalizeLineText(field));
          field = "";
        } else if (ch === "\r") {
          if (i + 1 < text.length && text.charAt(i + 1) === "\n") i += 1;
          row.push(normalizeLineText(field));
          rows.push(row);
          row = [];
          field = "";
        } else if (ch === "\n") {
          row.push(normalizeLineText(field));
          rows.push(row);
          row = [];
          field = "";
        } else {
          field += ch;
        }
      }
    }

    if (field.length > 0 || row.length > 0) {
      row.push(normalizeLineText(field));
      rows.push(row);
    }
    return rows;
  }

  // --- Row -> Quiz Question Mapping ---
  function classifyHeaderCell(text) {
    var s = normalizeLineText(text).toLowerCase();
    if (!s) return null;
    if (/^(no\.?|番号|#|id|番|q\.?no)$/.test(s)) return "no";
    if (s.indexOf("問題") >= 0 || s.indexOf("設問") >= 0 || s.indexOf("クイズ") >= 0 || s === "q" || s === "question") {
      return "question";
    }
    if (s.indexOf("答") >= 0 || s.indexOf("正解") >= 0 || s.indexOf("正誤") >= 0 || s.indexOf("〇×") >= 0 || s.indexOf("○×") >= 0 || s.indexOf("マルバツ") >= 0 || s === "ans" || s === "answer") {
      return "answer";
    }
    if (s.indexOf("解説") >= 0 || s.indexOf("説明") >= 0 || s.indexOf("補足") >= 0 || s.indexOf("メモ") >= 0 || s.indexOf("explain") >= 0 || s === "note") {
      return "explanation";
    }
    if (s.indexOf("ジャンル") >= 0 || s.indexOf("カテゴリ") >= 0 || s.indexOf("分野") >= 0 || s.indexOf("区分") >= 0 || s.indexOf("category") >= 0 || s === "genre" || s === "tag") {
      return "category";
    }
    return null;
  }

  function isPureIndexLike(text) {
    var s = normalizeLineText(text);
    return /^(q?\d{1,3}|第?\d{1,3}問?)$/i.test(s);
  }

  function rowsToQuestions(rawRows) {
    var rows = [];
    for (var i = 0; i < rawRows.length; i++) {
      var r = rawRows[i] || [];
      var hasContent = false;
      for (var c = 0; c < r.length; c++) {
        if (normalizeLineText(r[c])) {
          hasContent = true;
          break;
        }
      }
      if (hasContent) rows.push(r);
    }

    if (rows.length === 0) {
      return { questions: [], totalRows: 0, skippedRows: 0 };
    }

    var maxCols = 0;
    for (var j = 0; j < rows.length; j++) {
      if (rows[j].length > maxCols) maxCols = rows[j].length;
    }

    var firstRow = rows[0];
    var colMap = { question: -1, answer: -1, explanation: -1, category: -1, no: -1 };
    var headerHits = 0;

    for (var hc = 0; hc < firstRow.length; hc++) {
      var kind = classifyHeaderCell(firstRow[hc]);
      if (kind && colMap[kind] === -1) {
        colMap[kind] = hc;
        headerHits += 1;
      }
    }

    var hasHeader = (colMap.question >= 0 || colMap.answer >= 0) && headerHits >= 1;
    var startRow = hasHeader ? 1 : 0;

    // Infer answer column if missing
    if (colMap.answer === -1) {
      var bestAnsCol = -1;
      var bestAnsScore = 0;
      for (var cIdx = 0; cIdx < maxCols; cIdx++) {
        if (cIdx === colMap.question || cIdx === colMap.explanation || cIdx === colMap.category || cIdx === colMap.no) {
          continue;
        }
        var score = 0;
        for (var rIdx = startRow; rIdx < rows.length; rIdx++) {
          if (isAnswerToken(rows[rIdx][cIdx])) score += 1;
        }
        if (score > bestAnsScore) {
          bestAnsScore = score;
          bestAnsCol = cIdx;
        }
      }
      if (bestAnsCol >= 0 && bestAnsScore > 0) {
        colMap.answer = bestAnsCol;
      }
    }

    // Detect index-only leading column if no header
    if (!hasHeader && colMap.no === -1 && maxCols >= 3) {
      var idxCount = 0;
      var nonEmptyCount = 0;
      for (var ir = startRow; ir < rows.length; ir++) {
        var v0 = normalizeLineText(rows[ir][0]);
        if (v0) {
          nonEmptyCount += 1;
          if (isPureIndexLike(v0) && !isAnswerToken(v0)) idxCount += 1;
        }
      }
      if (nonEmptyCount > 0 && idxCount / nonEmptyCount >= 0.7 && colMap.answer !== 0) {
        colMap.no = 0;
      }
    }

    // Infer remaining columns (question, explanation, category)
    var remainingCols = [];
    for (var rc = 0; rc < maxCols; rc++) {
      if (rc !== colMap.no && rc !== colMap.answer && rc !== colMap.question && rc !== colMap.explanation && rc !== colMap.category) {
        remainingCols.push(rc);
      }
    }
    if (colMap.question === -1 && remainingCols.length > 0) {
      colMap.question = remainingCols.shift();
    }
    if (colMap.explanation === -1 && remainingCols.length > 0) {
      colMap.explanation = remainingCols.shift();
    }
    if (colMap.category === -1 && remainingCols.length > 0) {
      colMap.category = remainingCols.shift();
    }

    var questions = [];
    var skippedRows = 0;
    for (var qr = startRow; qr < rows.length; qr++) {
      var row = rows[qr];
      var qText = colMap.question >= 0 ? normalizeLineText(row[colMap.question]) : "";
      if (!qText) {
        skippedRows += 1;
        continue;
      }
      var rawAns = colMap.answer >= 0 ? row[colMap.answer] : "〇";
      var expText = colMap.explanation >= 0 ? normalizeLineText(row[colMap.explanation]) : "";
      var catText = colMap.category >= 0 ? normalizeLineText(row[colMap.category]) : "";

      questions.push({
        answer: normalizeAnswer(rawAns),
        question: qText,
        explanation: expText,
        category: catText
      });
    }

    return {
      questions: questions,
      totalRows: Math.max(0, rows.length - startRow),
      skippedRows: skippedRows
    };
  }

  // --- Main Parse Entrypoints ---
  function parseXlsxBytes(u8, fileName) {
    var entries = parseZipDirectory(u8);
    var workbookEntry = entries["xl/workbook.xml"];
    var relsEntry = entries["xl/_rels/workbook.xml.rels"];
    var sstEntry = entries["xl/sharedStrings.xml"];

    return Promise.all([
      readZipEntryText(u8, workbookEntry),
      readZipEntryText(u8, relsEntry),
      readZipEntryText(u8, sstEntry)
    ]).then(function (results) {
      var wbXml = results[0];
      var relsXml = results[1];
      var sstXml = results[2];

      var sharedStrings = parseSharedStrings(sstXml);
      var sheets = [];

      if (wbXml && relsXml) {
        var relDoc = parseXml(relsXml);
        var relEls = byLocalName(relDoc, "Relationship");
        var relMap = {};
        for (var i = 0; i < relEls.length; i++) {
          var id = relEls[i].getAttribute("Id");
          var target = relEls[i].getAttribute("Target");
          if (id && target) relMap[id] = resolveSheetTarget(target);
        }

        var wbDoc = parseXml(wbXml);
        var sheetEls = byLocalName(wbDoc, "sheet");
        for (var s = 0; s < sheetEls.length; s++) {
          var sEl = sheetEls[s];
          var sName = sEl.getAttribute("name") || ("Sheet" + (s + 1));
          var rId = sEl.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships", "id") ||
            sEl.getAttribute("r:id") ||
            sEl.getAttribute("id");
          var path = relMap[rId];
          if (path && entries[path]) {
            sheets.push({ name: sName, entry: entries[path] });
          }
        }
      }

      if (sheets.length === 0) {
        var fallbackNames = Object.keys(entries)
          .filter(function (k) { return /^xl\/worksheets\/sheet\d+\.xml$/i.test(k); })
          .sort(function (a, b) { return a.localeCompare(b, undefined, { numeric: true }); });
        for (var f = 0; f < fallbackNames.length; f++) {
          sheets.push({ name: "Sheet" + (f + 1), entry: entries[fallbackNames[f]] });
        }
      }

      if (sheets.length === 0) {
        throw new Error("Excelファイル内に読み込めるワークシートが見つかりませんでした。");
      }

      function trySheetAt(idx) {
        if (idx >= sheets.length) {
          throw new Error("ワークシート内にクイズ問題が見つかりませんでした。1行目に「問題文」「答え」の列を作成して入力してください。");
        }
        var targetSheet = sheets[idx];
        return readZipEntryText(u8, targetSheet.entry).then(function (sheetXml) {
          var rows = parseSheetRows(sheetXml, sharedStrings);
          var mapped = rowsToQuestions(rows);
          if (mapped.questions.length > 0) {
            return {
              questions: mapped.questions,
              sheetName: targetSheet.name,
              fileName: fileName || "",
              totalRows: mapped.totalRows,
              skippedRows: mapped.skippedRows
            };
          }
          return trySheetAt(idx + 1);
        });
      }

      return trySheetAt(0);
    });
  }

  function parseArrayBuffer(buffer, fileName) {
    var u8 = new Uint8Array(buffer);
    if (u8.length === 0) {
      return Promise.reject(new Error("ファイルが空です。"));
    }

    // Legacy .xls (OLE2 Compound File) signature check
    if (u8.length >= 8 && u8[0] === 0xd0 && u8[1] === 0xcf && u8[2] === 0x11 && u8[3] === 0xe0) {
      return Promise.reject(new Error("旧形式の .xls ファイルには対応していません。Excelで「.xlsx」または「.csv」形式で保存し直してから読み込んでください。"));
    }

    var isZip = u8.length >= 4 && u8[0] === 0x50 && u8[1] === 0x4b && u8[2] === 0x03 && u8[3] === 0x04;
    if (isZip || /\.xlsx$/i.test(fileName || "")) {
      return parseXlsxBytes(u8, fileName);
    }

    if (/\.(csv|tsv|txt)$/i.test(fileName || "") || !isZip) {
      try {
        var text = decodeCsvBytes(u8);
        var delim = detectCsvDelimiter(text, fileName);
        var rows = parseDelimitedText(text, delim);
        var mapped = rowsToQuestions(rows);
        if (mapped.questions.length === 0) {
          return Promise.reject(new Error("ファイル内に読み込める問題が見つかりませんでした。"));
        }
        return Promise.resolve({
          questions: mapped.questions,
          sheetName: delim === "\t" ? "TSV" : "CSV",
          fileName: fileName || "",
          totalRows: mapped.totalRows,
          skippedRows: mapped.skippedRows
        });
      } catch (err) {
        return Promise.reject(err);
      }
    }

    return Promise.reject(new Error("対応していないファイル形式です（.xlsx / .csv / .tsv に対応しています）。"));
  }

  function parseFile(file) {
    if (!file) return Promise.reject(new Error("ファイルが選択されていません。"));
    if (typeof file.arrayBuffer === "function") {
      return file.arrayBuffer().then(function (ab) {
        return parseArrayBuffer(ab, file.name);
      });
    }
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () {
        parseArrayBuffer(reader.result, file.name).then(resolve, reject);
      };
      reader.onerror = function () {
        reject(new Error("ファイルの読み込みに失敗しました。"));
      };
      reader.readAsArrayBuffer(file);
    });
  }

  // --- Template .xlsx Generator (STORE method 0 ZIP) ---
  var crcTable = null;
  function getCrcTable() {
    if (crcTable) return crcTable;
    var table = new Uint32Array(256);
    for (var n = 0; n < 256; n++) {
      var c = n;
      for (var k = 0; k < 8; k++) {
        c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
      }
      table[n] = c >>> 0;
    }
    crcTable = table;
    return table;
  }

  function crc32(u8) {
    var table = getCrcTable();
    var c = 0xffffffff;
    for (var i = 0; i < u8.length; i++) {
      c = table[(c ^ u8[i]) & 0xff] ^ (c >>> 8);
    }
    return (c ^ 0xffffffff) >>> 0;
  }

  function xmlEscape(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&apos;");
  }

  function colIndexToLetters(idx) {
    var n = idx + 1;
    var out = "";
    while (n > 0) {
      var rem = (n - 1) % 26;
      out = String.fromCharCode(65 + rem) + out;
      n = Math.floor((n - 1) / 26);
    }
    return out;
  }

  function buildWorksheetXml(rows) {
    var parts = [
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
      '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">',
      '<cols>',
      '<col min="1" max="1" width="48" customWidth="1"/>',
      '<col min="2" max="2" width="12" customWidth="1"/>',
      '<col min="3" max="3" width="48" customWidth="1"/>',
      '<col min="4" max="4" width="16" customWidth="1"/>',
      '</cols>',
      '<sheetData>'
    ];
    for (var r = 0; r < rows.length; r++) {
      var rowNum = r + 1;
      parts.push('<row r="' + rowNum + '">');
      var cols = rows[r];
      for (var c = 0; c < cols.length; c++) {
        var ref = colIndexToLetters(c) + rowNum;
        parts.push('<c r="' + ref + '" t="inlineStr"><is><t>' + xmlEscape(cols[c]) + '</t></is></c>');
      }
      parts.push('</row>');
    }
    parts.push('</sheetData></worksheet>');
    return parts.join("");
  }

  function buildStoreZip(fileMap) {
    var names = Object.keys(fileMap);
    var localChunks = [];
    var cdChunks = [];
    var offset = 0;

    for (var i = 0; i < names.length; i++) {
      var name = names[i];
      var nameBytes = utf8Encoder.encode(name);
      var dataBytes = utf8Encoder.encode(fileMap[name]);
      var crc = crc32(dataBytes);
      var size = dataBytes.length;

      var localHdr = new Uint8Array(30 + nameBytes.length);
      writeU32LE(localHdr, 0, 0x04034b50);
      writeU16LE(localHdr, 4, 20);
      writeU16LE(localHdr, 6, 0x0800); // UTF-8 filename flag
      writeU16LE(localHdr, 8, 0);      // STORE
      writeU16LE(localHdr, 10, 0);
      writeU16LE(localHdr, 12, 0);
      writeU32LE(localHdr, 14, crc);
      writeU32LE(localHdr, 18, size);
      writeU32LE(localHdr, 22, size);
      writeU16LE(localHdr, 26, nameBytes.length);
      writeU16LE(localHdr, 28, 0);
      localHdr.set(nameBytes, 30);

      localChunks.push(localHdr, dataBytes);

      var cdHdr = new Uint8Array(46 + nameBytes.length);
      writeU32LE(cdHdr, 0, 0x02014b50);
      writeU16LE(cdHdr, 4, 20);
      writeU16LE(cdHdr, 6, 20);
      writeU16LE(cdHdr, 8, 0x0800);
      writeU16LE(cdHdr, 10, 0);
      writeU16LE(cdHdr, 12, 0);
      writeU16LE(cdHdr, 14, 0);
      writeU32LE(cdHdr, 16, crc);
      writeU32LE(cdHdr, 20, size);
      writeU32LE(cdHdr, 24, size);
      writeU16LE(cdHdr, 28, nameBytes.length);
      writeU16LE(cdHdr, 30, 0);
      writeU16LE(cdHdr, 32, 0);
      writeU16LE(cdHdr, 34, 0);
      writeU16LE(cdHdr, 36, 0);
      writeU32LE(cdHdr, 38, 0);
      writeU32LE(cdHdr, 42, offset);
      cdHdr.set(nameBytes, 46);
      cdChunks.push(cdHdr);

      offset += localHdr.length + size;
    }

    var cdSize = 0;
    for (var j = 0; j < cdChunks.length; j++) cdSize += cdChunks[j].length;

    var eocd = new Uint8Array(22);
    writeU32LE(eocd, 0, 0x06054b50);
    writeU16LE(eocd, 4, 0);
    writeU16LE(eocd, 6, 0);
    writeU16LE(eocd, 8, names.length);
    writeU16LE(eocd, 10, names.length);
    writeU32LE(eocd, 12, cdSize);
    writeU32LE(eocd, 16, offset);
    writeU16LE(eocd, 20, 0);

    var all = localChunks.concat(cdChunks, [eocd]);
    return new Blob(all, {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    });
  }

  function createTemplateBlob(sampleQuestions) {
    var rows = [["問題文", "答え", "解説", "ジャンル"]];
    var list = (Array.isArray(sampleQuestions) && sampleQuestions.length > 0)
      ? sampleQuestions
      : [
          { question: "タコの心臓は、人間と同じく「1つ」だけである。", answer: "×", explanation: "タコには心臓が3つあります！", category: "雑学" },
          { question: "「いちご」は農林水産省の分類では「野菜」に分類されている。", answer: "〇", explanation: "草になる実は野菜（果実的野菜）に分類されます！", category: "グルメ" }
        ];

    for (var i = 0; i < list.length; i++) {
      var q = list[i];
      rows.push([
        normalizeLineText(q.question),
        normalizeAnswer(q.answer),
        normalizeLineText(q.explanation),
        normalizeLineText(q.category)
      ]);
    }

    var files = {
      "[Content_Types].xml":
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
        '<Default Extension="xml" ContentType="application/xml"/>' +
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
        '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
        '</Types>',
      "_rels/.rels":
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
        '</Relationships>',
      "xl/workbook.xml":
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
        '<sheets><sheet name="〇×クイズ" sheetId="1" r:id="rId1"/></sheets>' +
        '</workbook>',
      "xl/_rels/workbook.xml.rels":
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>' +
        '</Relationships>',
      "xl/worksheets/sheet1.xml": buildWorksheetXml(rows)
    };

    return buildStoreZip(files);
  }

  function downloadTemplate(sampleQuestions, filename) {
    var blob = createTemplateBlob(sampleQuestions);
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = filename || "marubatsu_quiz_template.xlsx";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 3000);
  }

  window.QuizExcel = {
    parseFile: parseFile,
    parseArrayBuffer: parseArrayBuffer,
    createTemplateBlob: createTemplateBlob,
    downloadTemplate: downloadTemplate,
    normalizeAnswer: normalizeAnswer,
    isAnswerToken: isAnswerToken
  };
})();
