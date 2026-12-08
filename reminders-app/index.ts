// La tarea en segundo plano debe definirse en el ámbito global, antes de montar la app,
// para que el sistema pueda ejecutarla aunque la interfaz no se abra.
import './src/services/backgroundSync';
import 'expo-router/entry';
