import { BarChart, LineChart } from 'echarts/charts';
import { GridComponent, TooltipComponent } from 'echarts/components';
import { init, use } from 'echarts/core';
import { SVGRenderer } from 'echarts/renderers';

// Solo las piezas que se usan: la biblioteca completa pesa varias veces más.
use([LineChart, BarChart, GridComponent, TooltipComponent, SVGRenderer]);

export { init };
