"""Initial data seeded into MongoDB the first time the server starts against an empty database.

After the first run, portfolios and discount codes are managed from /admin (this file is not read again).
"""

UN_COUNTRIES = [
    "USA", "UK", "France", "China", "Russia", "Japan", "South Korea", "Indonesia",
    "Malaysia", "Australia", "Brazil", "Argentina", "Norway", "Sweden", "Venezuela",
    "Saudi Arabia", "U.A.E", "Israel", "Syria", "Iran", "Iceland", "Pakistan",
    "India", "Myanmar", "Sri Lanka", "Germany", "Spain", "Italy", "Ukraine",
    "Mexico", "Nigeria", "South Africa", "Kenya", "Egypt", "Yemen",
]

IPL_ROLES = ["Owner", "Head Coach", "Team Manager", "Data Analyst"]
IPL_TEAMS = ["RCB", "MI", "CSK", "DC", "RR", "KKR", "LSG", "GT", "PBKS", "SRH"]

CCC_GROUPS = {
    "Dictators": ["Adolf Hitler", "Benito Mussolini", "Joseph Stalin", "Mao Zedong",
                  "Kim Jong Un", "Muammar Gaddafi", "Che Guevara", "Saddam Hussain"],
    "Democrats": ["Jawaharlal Nehru", "Nelson Mandela", "Aung San Kyi", "Winston Churchill",
                  "Abraham Lincoln", "Barak Obama", "Zohran Mamdani", "Mujibur Rehman"],
    "Neutral": ["Indira Gandhi", "Narendra Modi", "Margaret Thatcher", "Veer Savarkar",
                "Ayatollah Khomeni"],
}

LOK_SABHA_GROUPS = {
    "NDA": ["Narendra Modi", "Amit Shah", "Rajnath Singh", "Nirmala Sitharaman", "Annapurna Devi",
            "Prahlad Joshi", "Kirren Rijiju", "Dharmendra Pradhan", "Hardeep Singh Puri",
            "Anurag Thakur", "Chirag Paswan", "Tejasvi Surya", "Nitin Gadkari",
            "Brigmohan Agarwal", "Jyotiraditya Scindia", "Arjun Ram Meghwal", "Shivraj Singh Chauhan"],
    "Opposition": ["Rahul Gandhi", "Priyanka Gandhi", "K.C Venugopal", "Gaurav Gogoi",
                   "Shashi Tharoor", "Assauddin Owaisi", "Akhilesh Yadav", "Dimple Yadav",
                   "Mahua Moitra", "Abhishek Banerjee", "Supriya Sule", "Kanimozhi Karunanidhi",
                   "Kalyan Banerjee"],
}

LAW_COMMISSION_MEMBERS = [
    "Kapil Sibal",
    "Abhishek Manu Singhvi",
    "Menaka Guruswamy",
    "J. Sai Deepak",
    "Indira Jaising",
    "Mukul Rohatgi",
    "Harish Salve",
    "Gopal Subramanium",
    "Justice D.Y. Chandrachud",
    "Justice Rohinton Nariman",
    "Justice Joymalya Bagchi",
    "Justice K.S. Puttaswamy",
    "Justice A.P. Shah",
    "Nani Palkhivala",
    "Arundhati Roy",
    "Kavita Krishnan",
    "Yogendra Yadav",
    "Kanhaiya Kumar",
    "Ravish Kumar",
    "CJI Justice Surya Kant",
    "Arjun Ram Meghwal (BJP)",
    "Ram Jethmalani",
    "H.R. Khanna",
    "Saurabh Kirpal",
]

IP_SLOTS = {"Journalism": 15, "Photography": 15, "Videography": 10}

PORTFOLIO_MATRIX = {
    "UN Trade And Development": [{"group": "Countries", "items": [{"name": c} for c in UN_COUNTRIES]}],
    "UNGA: SOCHUM": [{"group": "Countries", "items": [{"name": c} for c in UN_COUNTRIES]}],
    "Lok Sabha": [
        {"group": g, "items": [{"name": n} for n in names]} for g, names in LOK_SABHA_GROUPS.items()
    ],
    "Law Commission of India": [
        {"group": "Members", "items": [{"name": n} for n in LAW_COMMISSION_MEMBERS]}
    ],
    "IPL Auction": [
        {"group": team, "items": [{"name": f"{team} — {role}"} for role in IPL_ROLES]}
        for team in IPL_TEAMS
    ],
    "Continuous Crisis Committee (CCC)": [
        {"group": g, "items": [{"name": n} for n in names]} for g, names in CCC_GROUPS.items()
    ],
    "International Press": [
        {"group": "Press Corps", "items": [{"name": role, "slots": slots} for role, slots in IP_SLOTS.items()]}
    ],
}

# (code, discount in rupees, description) — only inserted when the discount_codes collection is empty.
DEFAULT_DISCOUNT_CODES = [
    ("NHGOEL100", 100, "NH Goel - Rs 100 off"),
    ("KVA100", 100, "KVA - Rs 100 off"),
    ("BVB100", 100, "BVB - Rs 100 off"),
    ("DPSR100", 100, "DPS Raipur - Rs 100 off"),
    ("BRIGHTON100", 100, "Brighton - Rs 100 off"),
    ("KPSD100", 100, "KPS D - Rs 100 off"),
    ("KPSB100", 100, "KPS B - Rs 100 off"),
    ("KPST100", 100, "KPS T - Rs 100 off"),
    ("KPSS100", 100, "KPS S - Rs 100 off"),
    ("MGM100", 100, "MGM - Rs 100 off"),
    ("KVGS100", 100, "KVGS - Rs 100 off"),
    ("AARAMBH100", 100, "Aarambh - Rs 100 off"),
    ("RKC100", 100, "RKC - Rs 100 off"),
    ("DPSD100", 100, "DPS D - Rs 100 off"),
    ("DPSB100", 100, "DPS B - Rs 100 off"),
    ("RUNGTA100", 100, "Rungta - Rs 100 off"),
    ("XAVIERS100", 100, "Xaviers - Rs 100 off"),
]
