export const CONTACTS = [
  {
    label: "Vaishnavi Mishra",
    name: "Vaishnavi Mishra",
    phone: "+91 91795 83102",
    wa: "919179583102",
    active: true,
  },
  {
    label: "Anushka Dahake",
    name: "Anushka Dahake",
    phone: "+91 88153 69738",
    wa: "918815369738",
    active: true,
  },
  {
    label: "Diksha Sehrawat",
    name: "Diksha Sehrawat",
    phone: "+91 81684 78459",
    wa: "918168478459",
    active: true,
  },
];

export const waLink = (wa, text) =>
  `https://wa.me/${wa}?text=${encodeURIComponent(text)}`;

export const DEFAULT_WA_TEXT =
  "Hello! I am interested in registering for Kaanger Valley Academy MUN 2027.";
