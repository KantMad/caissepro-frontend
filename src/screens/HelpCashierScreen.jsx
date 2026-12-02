// Écran d'aide : le contenu (fiches + tutoriels guidés) est dans src/guide/contenu/*.js,
// l'affichage dans src/guide/Guide.jsx (EcranAide). Ne plus écrire d'aide ici.
import React from "react";
import { EcranAide } from "../guide/Guide.jsx";

function HelpCashierScreen() { return <EcranAide titre="Aide Caissier" />; }

export default HelpCashierScreen;
export { HelpCashierScreen };
