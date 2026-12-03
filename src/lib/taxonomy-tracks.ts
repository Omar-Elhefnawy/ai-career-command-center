// Small re-export hub to avoid circular imports between taxonomy and readiness.
export { extractSkills, TRACKS, type Track } from "./taxonomy";
import type { Track } from "./taxonomy";

const TRACK_SKILLS: Record<Track, string[]> = {
  SEMICONDUCTOR: ["Digital Logic Design", "CMOS & VLSI Fundamentals", "Verilog", "Semiconductor Physics", "Computer Architecture", "Python", "Linux", "EDA Tools"],
  DIGITAL_IC: ["Digital Logic Design", "Verilog", "SystemVerilog", "RTL Design", "Design Verification", "Computer Architecture", "FPGA", "ASIC Design Flow", "Linux", "Python"],
  EMBEDDED: ["C", "Embedded C", "Microcontrollers", "ARM Cortex-M", "STM32", "Communication Protocols", "RTOS", "Circuit Design & Electronics", "Lab Instruments", "Git", "Arduino", "Proteus"],
  HARDWARE: ["Circuit Design & Electronics", "PCB Design", "Digital Logic Design", "Microcontrollers", "Lab Instruments", "FPGA", "Python", "C", "Robotics", "CAD / 3D Design", "Arduino"],
  RESEARCH: ["Research Methods", "Technical Writing", "Python", "MATLAB", "Computer Architecture", "Digital Logic Design"],
  MASTERS: ["Research Methods", "Technical Writing", "Digital Logic Design", "CMOS & VLSI Fundamentals", "Computer Architecture", "Leadership"],
};
export const RUBRIC_SKILLS_FOR = (t: Track) => TRACK_SKILLS[t];
