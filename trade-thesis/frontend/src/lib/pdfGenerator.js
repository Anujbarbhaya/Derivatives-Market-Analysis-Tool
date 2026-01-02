// frontend/src/lib/pdfGenerator.js
import React from "react";
import { Document, Page, Text, View, StyleSheet, pdf } from "@react-pdf/renderer";

const styles = StyleSheet.create({
  page: {
    padding: 24,
    fontSize: 11,
    lineHeight: 1.5,
    fontFamily: "Helvetica",
  },
  header: {
    marginBottom: 12,
    borderBottom: "1pt solid #e2e8f0",
    paddingBottom: 8,
  },
  title: {
    fontSize: 16,
    marginBottom: 4,
  },
  subtitle: {
    fontSize: 11,
    color: "#64748b",
  },
  section: {
    marginTop: 12,
    marginBottom: 8,
  },
  sectionTitle: {
    fontSize: 13,
    marginBottom: 6,
  },
  box: {
    border: "1pt solid #e2e8f0",
    borderRadius: 4,
    padding: 6,
    marginBottom: 4,
  },
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 2,
  },
  label: {
    fontWeight: "bold",
  },
  text: {
    fontSize: 11,
  },
});

function formatValue(v) {
  if (v === "" || v == null) return "—";
  return String(v);
}

function hasAnyYvaValue(yva) {
  if (!yva || typeof yva !== "object") return false;
  return !(yva.hva == null && yva.lva == null && yva.poc == null);
}

function TradeThesisPDF({ snapshot, label }) {
  const {
    instrument,
    session_date,
    normal_value_areas = [],
    composite_value_areas = [],

    // ✅ stored snake_case in DB + archives
    yesterday_value_area = null,

    bigger_timeframe_levels = [],
    zones = [],
    trade_plan = "",
  } = snapshot || {};

  // Fallback in case something passes camelCase snapshot
  const yva = yesterday_value_area ?? snapshot?.yesterdayValueArea ?? null;
  const showYva = hasAnyYvaValue(yva);

  return (
    <Document>
      <Page size="A4" style={styles.page}>
        {/* Header */}
        <View style={styles.header}>
          <Text style={styles.title}>{label || "Intraday Trade Thesis"}</Text>
          <Text style={styles.subtitle}>
            {instrument || "Instrument"} · {session_date || ""}
          </Text>
        </View>

        {/* ✅ Yesterday's Value Area (show first) */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Yesterday&apos;s Value Area</Text>
          {!showYva ? (
            <Text style={styles.text}>No yesterday value area defined.</Text>
          ) : (
            <View style={styles.box}>
              <View style={styles.row}>
                <Text style={styles.label}>YHVA:</Text>
                <Text style={styles.text}>{formatValue(yva.hva)}</Text>
              </View>
              <View style={styles.row}>
                <Text style={styles.label}>YLVA:</Text>
                <Text style={styles.text}>{formatValue(yva.lva)}</Text>
              </View>
              <View style={styles.row}>
                <Text style={styles.label}>YPOC:</Text>
                <Text style={styles.text}>{formatValue(yva.poc)}</Text>
              </View>
            </View>
          )}
        </View>

        {/* Normal Value Areas */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Normal Value Areas</Text>
          {normal_value_areas.length === 0 && (
            <Text style={styles.text}>No normal value areas defined.</Text>
          )}
          {normal_value_areas.map((nva, idx) => (
            <View key={idx} style={styles.box}>
              <View style={styles.row}>
                <Text style={styles.label}>HVA:</Text>
                <Text style={styles.text}>{formatValue(nva.hva)}</Text>
              </View>
              <View style={styles.row}>
                <Text style={styles.label}>LVA:</Text>
                <Text style={styles.text}>{formatValue(nva.lva)}</Text>
              </View>
              <View style={styles.row}>
                <Text style={styles.label}>POC:</Text>
                <Text style={styles.text}>{formatValue(nva.poc)}</Text>
              </View>
            </View>
          ))}
        </View>

        {/* Composite Value Areas */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Composite Value Areas</Text>
          {composite_value_areas.length === 0 && (
            <Text style={styles.text}>No composite value areas defined.</Text>
          )}
          {composite_value_areas.map((cva, idx) => (
            <View key={idx} style={styles.box}>
              <View style={styles.row}>
                <Text style={styles.label}>CHVA:</Text>
                <Text style={styles.text}>{formatValue(cva.chva)}</Text>
              </View>
              <View style={styles.row}>
                <Text style={styles.label}>CLVA:</Text>
                <Text style={styles.text}>{formatValue(cva.clva)}</Text>
              </View>
              <View style={styles.row}>
                <Text style={styles.label}>CPOC:</Text>
                <Text style={styles.text}>{formatValue(cva.cpoc)}</Text>
              </View>
            </View>
          ))}
        </View>

        {/* Bigger Timeframe Levels */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Bigger Timeframe Levels</Text>
          {bigger_timeframe_levels.length === 0 && (
            <Text style={styles.text}>No bigger timeframe levels defined.</Text>
          )}
          {bigger_timeframe_levels.map((lvl, idx) => (
            <View key={idx} style={styles.box}>
              <View style={styles.row}>
                <Text style={styles.label}>Name:</Text>
                <Text style={styles.text}>{formatValue(lvl.name)}</Text>
              </View>
              <View style={styles.row}>
                <Text style={styles.label}>Price:</Text>
                <Text style={styles.text}>{formatValue(lvl.price)}</Text>
              </View>
              <View style={styles.row}>
                <Text style={styles.label}>Timeframe:</Text>
                <Text style={styles.text}>{formatValue(lvl.timeframe)}</Text>
              </View>
            </View>
          ))}
        </View>

        {/* Zones */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Supply / Demand Zones</Text>
          {zones.length === 0 && <Text style={styles.text}>No zones defined.</Text>}
          {zones.map((z, idx) => (
            <View key={idx} style={styles.box}>
              <View style={styles.row}>
                <Text style={styles.label}>Type:</Text>
                <Text style={styles.text}>{formatValue(z.type)}</Text>
              </View>
              <View style={styles.row}>
                <Text style={styles.label}>Name:</Text>
                <Text style={styles.text}>{formatValue(z.name)}</Text>
              </View>
              <View style={styles.row}>
                <Text style={styles.label}>Top:</Text>
                <Text style={styles.text}>{formatValue(z.top)}</Text>
              </View>
              <View style={styles.row}>
                <Text style={styles.label}>Bottom:</Text>
                <Text style={styles.text}>{formatValue(z.bottom)}</Text>
              </View>
              <View style={styles.row}>
                <Text style={styles.label}>Timeframe:</Text>
                <Text style={styles.text}>{formatValue(z.timeframe)}</Text>
              </View>
            </View>
          ))}
        </View>

        {/* Trade Plan */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Trade Plan / Hypo</Text>
          <View style={styles.box}>
            <Text style={styles.text}>
              {trade_plan || "No trade plan text provided."}
            </Text>
          </View>
        </View>
      </Page>
    </Document>
  );
}

// Helper to turn the React PDF doc into a buffer for API routes
export async function generatePDFBuffer(snapshot, label) {
  const doc = <TradeThesisPDF snapshot={snapshot} label={label} />;
  const instance = pdf(doc);
  const buffer = await instance.toBuffer();
  return buffer;
}
