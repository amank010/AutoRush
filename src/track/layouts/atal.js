import { realRoute, geoFrame } from '../route.js';

// The Atal Tunnel: a sprint, one run from below its South Portal through the
// mountain and out into Lahaul. Real roads at their real size (1:1), traced
// from OpenStreetMap and checked against four drives along them (February
// 2021 in snow both ways, a 2024 trip in snow, a summer scooter ride), their
// climb from the elevation model (SRTM), smoothed and held to real grades:
//
//  - up the Manali-Leh highway (NH-3) above Dhundi, from the camp below
//    hairpin 5, round hairpins 5 and 6, up the long climb under the snow
//    walls to the South Portal (3,060 m)
//  - through the Atal Tunnel (really 9.02 km: here 1.6 km, the one liberty
//    of scale; the mountain over it is the real ground either side, stitched
//    under a ridge: track/demData.js, scripts/geo/build-dem.mjs)
//  - out of the North Portal at Teling, over the green truss bridge across
//    the Chandra, left at the junction onto NH-3 down the valley towards
//    Sissu, the finish 2 km on with the whole snow-white valley ahead
//
// The North Portal's side of the map is moved south along the tunnel's line
// by the 7.4 km taken out of it (NORTH_SHIFT, the map's own frame); the lap
// a sprint still needs (the game's races are laps: Track) closes deep
// underground, hidden, past the run-out beyond the finish line.
//
// Liberties, each said where it's made: the tunnel's length; hairpins 5 and
// 6 widened at their apexes (Himachal widens them for trucks; the map's
// centre lines are tighter than an auto-rickshaw race can take).

// SPINE: NH-3's centre line, real metres east (x) and south (z) of 32.36 N,
// 77.13 E (route.js GEO_FRAMES.manali), every 8 m from the north end of the
// Dhundi bridge (u = 0) to the South Portal (u ~ 4,304); HEIGHT: the road
// there, metres above sea level
const SPINE = [
  81.4, 969.5, 86.5, 964.5, 92.2, 958.9, 96.7, 952.7, 99.1, 945.1, 101, 937.4, 99.3, 930.3, 94.9, 923.7, 90.4, 917, 86, 910.4,
  81.6, 903.7, 76.7, 897.5, 70.6, 892.2, 64.5, 887.1, 58.5, 881.8, 53.1, 875.9, 47.9, 869.9, 42.7, 863.8, 38, 857.3, 33.4, 850.8,
  29.1, 844.1, 25.4, 837, 21.8, 829.8, 18.6, 822.5, 15.6, 815.1, 12.7, 807.6, 10.3, 800, 7.9, 792.4, 4.1, 785.4, -0.1, 778.6,
  -4.8, 772.2, -9.8, 765.9, -15, 759.9, -20.7, 754.2, -26.3, 748.5, -32, 742.9, -37.9, 737.5, -43.8, 732.1, -49.7, 726.7, -55.6, 721.2,
  -61.4, 715.8, -67.2, 710.2, -72.9, 704.6, -78.6, 699, -84.1, 693.3, -89.7, 687.5, -95.2, 681.7, -100.7, 675.9, -106.1, 670, -111.4, 664,
  -116.6, 657.9, -121.8, 651.9, -126.5, 645.4, -130.6, 638.5, -133.6, 631.2, -135.9, 623.6, -137.6, 615.8, -138.6, 607.8, -139.5, 599.9, -139.9, 591.9,
  -140.2, 583.9, -140.5, 575.9, -140.7, 567.9, -140.9, 559.9, -141, 551.9, -141, 543.9, -140.9, 535.9, -140.6, 527.9, -140.2, 519.9, -139.5, 512,
  -136.9, 505.1, -131.2, 506.4, -129.3, 513.9, -128.6, 521.8, -128.3, 529.8, -128, 537.8, -127.3, 545.8, -126.2, 553.7, -125, 561.6, -123.5, 569.5,
  -122, 577.3, -119.9, 585, -117.6, 592.7, -115.2, 600.3, -112.1, 607.7, -108.7, 615, -104.5, 621.7, -99.9, 628.2, -95.2, 634.7, -90.2, 640.9,
  -84.6, 646.6, -78.9, 652.3, -73, 657.6, -66.9, 662.8, -60.8, 667.9, -54.6, 673.1, -48.4, 678.1, -42.1, 683, -35.8, 687.9, -29.4, 692.7,
  -22.6, 696.9, -15.6, 700.9, -8.7, 704.8, -1.7, 708.8, 5, 713.2, 11.6, 717.6, 18.3, 722, 24.9, 726.5, 31.6, 730.9, 38.2, 735.4,
  44.9, 739.8, 51.5, 744.3, 58, 748.9, 64.1, 754.1, 70.2, 759.3, 76.1, 764.7, 81.6, 770.5, 87, 776.4, 92.3, 782.4, 96.8, 788.9,
  101.1, 795.7, 105.3, 802.5, 109.5, 809.3, 113.7, 816.1, 117.4, 823.2, 120.7, 830.5, 123.7, 837.9, 126.7, 845.3, 131, 851.8, 137.8, 853.3,
  141.8, 847.6, 140.8, 839.9, 138.3, 832.3, 135.5, 824.8, 132.2, 817.5, 128.8, 810.3, 125.1, 803.2, 121.5, 796, 117.9, 788.9, 114.7, 781.6,
  111.5, 774.2, 108, 767, 104, 760.1, 99, 754, 93.4, 748.2, 87.5, 742.8, 81.7, 737.3, 76, 731.7, 70.3, 726.1, 65.1, 720.1,
  59.9, 713.9, 55, 707.6, 50.4, 701.1, 45.9, 694.5, 41.6, 687.8, 37.3, 681, 33.2, 674.1, 29.3, 667.1, 25.4, 660.2, 20.8, 653.7,
  15.8, 647.4, 10.8, 641.1, 5.6, 635.1, 0.2, 629.2, -5.2, 623.2, -10.5, 617.3, -15.5, 611, -20.2, 604.6, -24.8, 598.1, -29.3, 591.4,
  -33.7, 584.8, -38, 578, -42.2, 571.2, -46, 564.2, -49.4, 556.9, -52.1, 549.4, -54.5, 541.8, -56.9, 534.1, -58.9, 526.4, -60.4, 518.6,
  -61.9, 510.7, -63.4, 502.9, -65, 495, -66.5, 487.1, -68, 479.3, -69.5, 471.4, -70.8, 463.5, -71.9, 455.6, -73.1, 447.7, -74.4, 439.8,
  -75.3, 431.9, -75.2, 424.1, -70.2, 419.8, -64.9, 424.2, -62.7, 431.8, -61, 439.6, -59.6, 447.5, -57.9, 455.3, -55.8, 463, -53.5, 470.7,
  -50.6, 478.1, -47.6, 485.5, -44.3, 492.8, -40.8, 500, -37.7, 507.4, -35.2, 515, -32.6, 522.5, -29.7, 530, -26, 537, -21.3, 543.5,
  -16.4, 549.8, -11.1, 555.8, -5.7, 561.7, -0.4, 567.7, 5.1, 573.5, 10.5, 579.4, 16.3, 584.9, 22.4, 590.1, 28.5, 595.3, 34.8, 600.2,
  41.2, 604.9, 47.7, 609.7, 53.7, 614.9, 59.4, 620.5, 63.6, 627.2, 67.3, 634.3, 71.3, 641.1, 76.9, 646.9, 82.8, 652.2, 89.3, 656.8,
  95.9, 661.4, 102.5, 665.8, 109.3, 670.1, 116, 674.4, 122.7, 678.8, 129.5, 683.1, 136.1, 687.5, 142.8, 691.9, 149.5, 696.3, 156.2, 700.7,
  162.7, 705.4, 169.2, 710, 176, 714.2, 183.4, 714.8, 188.6, 709.7, 188.1, 702.1, 184.7, 694.9, 180.5, 688.1, 176, 681.4, 171.4, 674.9,
  166.7, 668.4, 162.1, 661.9, 157.4, 655.4, 152.7, 648.9, 148.1, 642.4, 143.4, 635.9, 138.7, 629.4, 134, 623, 129.3, 616.5, 124.6, 610.1,
  119.8, 603.6, 115.1, 597.1, 110.4, 590.7, 105.7, 584.2, 101, 577.8, 96.2, 571.3, 91.3, 565, 86.1, 558.9, 80.9, 552.9, 75.6, 546.8,
  70.4, 540.8, 65.2, 534.7, 59.9, 528.7, 54.6, 522.7, 49.3, 516.7, 44.1, 510.7, 38.9, 504.6, 33.7, 498.5, 28.4, 492.5, 23.2, 486.4,
  20, 479.4, 21.8, 472.2, 28, 467.9, 35.9, 467.6, 43.7, 469.2, 51.4, 471.3, 58.8, 474.3, 66.1, 477.4, 73.4, 480.8, 79.9, 485.3,
  86.4, 490.1, 92.9, 494.8, 99.3, 499.5, 105.7, 504.3, 112.2, 509, 118.6, 513.8, 124.9, 518.7, 131.2, 523.6, 137.5, 528.6, 143.8, 533.6,
  150.1, 538.4, 156.9, 542.6, 163.8, 546.7, 170.6, 550.9, 177.5, 555, 184.3, 559.1, 191.2, 563.1, 198.2, 567.1, 205.2, 571, 212.2, 574.9,
  219, 578.9, 225.1, 584.1, 230.9, 589.6, 236.6, 595.2, 242.2, 600.9, 247.3, 607.1, 252.4, 613.2, 257.5, 619.4, 262.6, 625.5, 267.7, 631.7,
  271.7, 638.5, 275.1, 645.8, 278.2, 653.1, 280.6, 660.8, 282.9, 668.4, 285.2, 676.1, 288, 683.6, 292.3, 690.2, 297.4, 696.3, 303.3, 701.7,
  309.6, 706.6, 316.3, 710.9, 323.3, 714.9, 330.2, 718.9, 337, 723.1, 343.8, 727.3, 350.6, 731.6, 357.3, 735.9, 364.1, 740.2, 370.8, 744.5,
  377.5, 748.9, 383.9, 753.6, 390.3, 758.5, 396.7, 763.3, 403, 768.2, 408.4, 774.1, 413.6, 780.2, 418.7, 786.3, 423.3, 792.8, 427.8, 799.4,
  432.4, 806, 437, 812.6, 441.8, 818.9, 446.7, 825.2, 451.7, 831.6, 456.6, 837.9, 461.5, 844.2, 466.3, 850.6, 470.6, 857.3, 474.8, 864.1,
  479.1, 870.9, 483.4, 877.6, 489, 882.5, 494.9, 879.8, 494.5, 872.4, 491.4, 865, 488.3, 857.7, 485.1, 850.3, 481.7, 843.1, 478.3, 835.8,
  475, 828.6, 471.7, 821.3, 468.4, 814, 465, 806.7, 461.7, 799.4, 458.4, 792.2, 455.1, 784.9, 451.8, 777.6, 448.5, 770.3, 445.1, 763,
  441.8, 755.8, 438.5, 748.5, 435.2, 741.2, 431.9, 733.9, 428.6, 726.6, 425.4, 719.3, 422.3, 711.9, 419.2, 704.5, 416.1, 697.2, 413.1, 689.8,
  410.5, 682.2, 408, 674.6, 405.4, 667, 403, 659.4, 400.6, 651.8, 398.3, 644.1, 395.9, 636.5, 393.6, 628.8, 391.5, 621.1, 389.3, 613.4,
  387.1, 605.7, 384.7, 598.1, 382.2, 590.5, 379.7, 582.9, 376.7, 575.5, 373.4, 568.2, 370.2, 560.9, 368.1, 553.2, 366.2, 545.4, 364, 537.7,
  361.2, 530.2, 357.8, 523, 353.7, 516.1, 349, 509.7, 344.2, 503.3, 339.6, 496.8, 335, 490.2, 330.5, 483.6, 326, 477, 321.5, 470.4,
  316.7, 463.9, 311.8, 457.6, 306.9, 451.3, 301.9, 445.1, 296.2, 439.5, 290.4, 434, 284.7, 428.4, 279, 422.7, 273.4, 417, 267.8, 411.4,
  262.1, 405.7, 256.5, 400, 250.8, 394.3, 245.2, 388.7, 239.6, 383, 233.9, 377.3, 227.9, 372.1, 221.1, 368, 214.3, 363.8, 207.7, 359.3,
  201.1, 354.7, 194.5, 350.2, 187.9, 345.6, 181.6, 340.7, 175.4, 335.7, 169.2, 330.6, 163, 325.6, 156.8, 320.5, 150.8, 315.2, 144.8, 309.9,
  140.2, 303.6, 137.4, 296.2, 136.5, 288.3, 136.9, 280.3, 138.9, 272.7, 142.3, 265.5, 145.7, 258.2, 148.7, 250.8, 150.4, 243.1, 151.8, 235.2,
  152.3, 227.2, 152.6, 219.2, 152.9, 211.2, 152.9, 203.2, 152.2, 195.3, 151.5, 187.3, 150.8, 179.3, 150, 171.4, 149.3, 163.4, 148.9, 155.4,
  148.8, 147.4, 149, 139.4, 150, 131.5, 151.4, 123.6, 153.8, 116, 156.3, 108.4, 158.8, 100.8, 161.6, 93.4, 165.4, 86.3, 169.3, 79.4,
  173.5, 72.6, 178.4, 66.3, 183.4, 60, 188.4, 53.7, 192.6, 47, 195.8, 39.7, 198.8, 32.3, 200.4, 24.5, 201.1, 16.6, 201.1, 8.6,
  200.7, 0.6, 200.1, -7.3, 197.7, -14.9, 194.5, -22.3, 191, -29.5, 188, -36.8, 186.8, -44.7, 187.3, -52.5, 190.1, -60, 194, -67,
  198.8, -73.4, 203.7, -79.6, 208.7, -85.9, 213.6, -92.2, 218.6, -98.5, 223.6, -104.7, 228.5, -111, 233.5, -117.3, 238.1, -123.8, 242.5, -130.5,
  246.8, -137.2, 250.8, -144.1, 254.4, -151.3, 256.3, -159, 257.8, -166.8, 258.5, -174.8, 258.7, -182.8, 257.5, -190.6, 256.2, -198.5, 255.3, -206.5,
  254.9, -214.5, 254.5, -222.5, 254.5, -230.4, 255, -238.4, 255.8, -246.3, 257.7, -254.1, 259.7, -261.9, 261.7, -269.6, 263.6, -277.4, 265.9, -285,
  268.6, -292.6, 271.4, -300.1, 274.2, -307.6, 277, -315.1, 279.8, -322.6, 282.6, -330.1, 285.3, -337.6, 288.1, -345, 290.9, -352.5,
];
const HEIGHT_MAP = [
  2809.1, 2809.6, 2810.2, 2810.9, 2811.6, 2812.2, 2812.9, 2813.5, 2814.2, 2814.9, 2815.5, 2816.2, 2816.9, 2817.5, 2818.2, 2818.8, 2819.5, 2820.2, 2820.8, 2821.5,
  2822.2, 2822.8, 2823.5, 2824.1, 2824.8, 2825.5, 2826.1, 2826.8, 2827.5, 2828.1, 2828.8, 2829.5, 2830.1, 2830.8, 2831.4, 2832.1, 2832.8, 2833.4, 2834.1, 2834.8,
  2835.4, 2836.1, 2836.7, 2837.4, 2838.1, 2838.7, 2839.4, 2840.1, 2840.7, 2841.4, 2842, 2842.7, 2843.4, 2844, 2844.7, 2845.4, 2846, 2846.7, 2847.3, 2848,
  2848.7, 2849.3, 2850, 2850.7, 2851.3, 2852, 2852.7, 2853.3, 2854, 2854.6, 2855.3, 2856, 2856.6, 2857.3, 2858, 2858.6, 2859.3, 2859.9, 2860.6, 2861.3,
  2861.9, 2862.3, 2862.4, 2862.5, 2862.5, 2862.5, 2862.7, 2863.1, 2863.6, 2864.1, 2864.7, 2865.3, 2866, 2866.7, 2867.3, 2868, 2868.6, 2869.3, 2870, 2870.6,
  2871.3, 2872, 2872.6, 2873.3, 2873.9, 2874.6, 2875.3, 2875.9, 2876.6, 2877.3, 2877.9, 2878.6, 2879.2, 2879.9, 2880.6, 2881.2, 2881.9, 2882.6, 2883.2, 2883.8,
  2884.2, 2884.3, 2884.4, 2884.6, 2884.9, 2885.4, 2886, 2886.6, 2887.3, 2888, 2888.6, 2889.3, 2889.9, 2890.6, 2891.3, 2891.9, 2892.6, 2893.3, 2893.9, 2894.6,
  2895.2, 2895.9, 2896.6, 2897.2, 2897.9, 2898.6, 2899.2, 2899.9, 2900.5, 2901.2, 2901.7, 2902.1, 2902.2, 2902.2, 2902.3, 2902.3, 2902.3, 2902.3, 2902.2, 2902.2,
  2902.2, 2902.2, 2902.2, 2902.2, 2902.1, 2902.1, 2902.1, 2902.1, 2902.3, 2902.7, 2903.3, 2904, 2904.6, 2905.3, 2905.9, 2906.6, 2907.2, 2907.6, 2907.9, 2908.1,
  2908.3, 2908.7, 2909.1, 2909.7, 2910.4, 2911, 2911.7, 2912.3, 2913, 2913.7, 2914.3, 2915, 2915.7, 2916.3, 2917, 2917.6, 2918.2, 2918.6, 2918.7, 2918.7,
  2918.7, 2918.6, 2918.6, 2918.6, 2918.6, 2918.6, 2918.6, 2918.5, 2918.5, 2918.5, 2918.5, 2918.5, 2918.4, 2918.4, 2918.4, 2918.4, 2918.4, 2918.4, 2918.3, 2918.3,
  2918.3, 2918.3, 2918.3, 2918.3, 2918.2, 2918.2, 2918.2, 2918.2, 2918.2, 2918.2, 2918.1, 2918.1, 2918.1, 2918.1, 2918.1, 2918.1, 2918.3, 2918.8, 2919.4, 2920.1,
  2920.7, 2921.4, 2922.1, 2922.7, 2923.4, 2924.1, 2924.7, 2925.4, 2926, 2926.7, 2927.4, 2928, 2928.6, 2929.3, 2929.9, 2930.6, 2931.2, 2931.9, 2932.6, 2933.2,
  2933.9, 2934.5, 2935.2, 2935.6, 2935.8, 2935.8, 2935.8, 2935.8, 2935.8, 2935.8, 2935.8, 2936.1, 2936.6, 2937.3, 2937.9, 2938.6, 2939.2, 2939.9, 2940.6, 2941.2,
  2941.9, 2942.6, 2943.2, 2943.9, 2944.5, 2945.2, 2945.9, 2946.5, 2947.2, 2947.8, 2948.3, 2948.7, 2949, 2949.6, 2950.2, 2950.8, 2951.4, 2952, 2952.4, 2952.5,
  2952.6, 2952.6, 2952.5, 2952.5, 2952.5, 2952.5, 2952.5, 2952.5, 2952.4, 2952.4, 2952.4, 2952.4, 2952.4, 2952.4, 2952.3, 2952.3, 2952.3, 2952.3, 2952.3, 2952.3,
  2952.2, 2952.2, 2952.2, 2952.2, 2952.2, 2952.2, 2952.1, 2952.1, 2952.1, 2952.1, 2952.2, 2952.6, 2953.2, 2953.9, 2954.5, 2955.2, 2955.8, 2956.5, 2957.2, 2957.8,
  2958.5, 2959.2, 2959.8, 2960.5, 2961.1, 2961.8, 2962.5, 2963.1, 2963.8, 2964.5, 2965.1, 2965.8, 2966.5, 2967.1, 2967.8, 2968.4, 2969.1, 2969.8, 2970.4, 2971.1,
  2971.8, 2972.4, 2973.1, 2973.7, 2974.4, 2975.1, 2975.7, 2976.1, 2976.3, 2976.3, 2976.3, 2976.3, 2976.3, 2976.3, 2976.2, 2976.2, 2976.4, 2976.7, 2977.3, 2978,
  2978.6, 2979.3, 2979.9, 2980.6, 2981.3, 2981.9, 2982.6, 2983.2, 2983.8, 2984.2, 2984.5, 2984.7, 2985.1, 2985.7, 2986.4, 2987, 2987.7, 2988.4, 2989, 2989.7,
  2990.3, 2991, 2991.7, 2992.3, 2993, 2993.7, 2994.3, 2995, 2995.6, 2996.3, 2997, 2997.6, 2998.3, 2999, 2999.6, 3000.3, 3001, 3001.6, 3002.3, 3002.9,
  3003.6, 3004.3, 3004.9, 3005.6, 3006.3, 3006.9, 3007.6, 3008.2, 3008.9, 3009.6, 3010.2, 3010.9, 3011.6, 3012.2, 3012.9, 3013.5, 3014.2, 3014.9, 3015.5, 3016.2,
  3016.9, 3017.5, 3018.2, 3018.8, 3019.5, 3020.2, 3020.8, 3021.5, 3022.2, 3022.8, 3023.5, 3024.2, 3024.8, 3025.5, 3026.1, 3026.8, 3027.4, 3028, 3028.4, 3028.7,
  3029.2, 3029.8, 3030.4, 3031.1, 3031.8, 3032.4, 3033.1, 3033.8, 3034.4, 3035.1, 3035.8, 3036.4, 3037.1, 3037.7, 3038.4, 3039.1, 3039.7, 3040.4, 3041.1, 3041.7,
  3042.4, 3043, 3043.7, 3044.4, 3045, 3045.7, 3046.4, 3047, 3047.7, 3048.3, 3049, 3049.7, 3050.3, 3051, 3051.7, 3052.3, 3053, 3053.6, 3054.3, 3055,
  3055.6, 3056.3, 3057, 3057.6, 3058.3, 3059, 3059.6, 3060.1, 3060.4, 3060.5, 3060.5, 3060.5, 3060.5, 3060.4, 3060.4, 3060.4, 3060.4, 3060.4, 3060.4, 3060.3,
  3060.3, 3060.3, 3060.3, 3060.3, 3060.2, 3060.2, 3060.2, 3060.2, 3060.2, 3060.2, 3060.1, 3060.1, 3060.1, 3060.1, 3060.1, 3060.1, 3060, 3060, 3060,
];

// NORTH: the road out of the North Portal (its real place, the map's frame),
// every 8 m: the bend down to the bridge, the bridge over the Chandra, the
// junction, and NH-3 west down the valley (c = 0 at the portal); NORTH_HEIGHT
// the road there (m above sea level)
const NORTH = [
  3254, -8852.5, 3259.6, -8856.8, 3266.7, -8860.2, 3274.6, -8861.5, 3282.5, -8860.8, 3289.9, -8857.9, 3296.2, -8853.2, 3301.2, -8847, 3305.4, -8840.2, 3310.6, -8834.2,
  3316.9, -8829.4, 3324, -8825.8, 3331.7, -8823.8, 3339.7, -8823.3, 3347.6, -8824.4, 3355.1, -8827.1, 3361.9, -8831.1, 3367.8, -8836.5, 3372.7, -8842.8, 3377.3, -8849.3,
  3382.1, -8855.7, 3387, -8862.1, 3391.9, -8868.4, 3396.8, -8874.7, 3401.6, -8881.1, 3406.5, -8887.4, 3411.4, -8893.8, 3416.3, -8900.1, 3421.1, -8906.4, 3426, -8912.8,
  3430.9, -8919.1, 3435.8, -8925.5, 3440.7, -8931.8, 3445.7, -8938, 3450.7, -8944.2, 3455.8, -8950.4, 3460.2, -8956.6, 3458.3, -8963.6, 3454.6, -8970.7, 3449.8, -8976.9,
  3444, -8982.3, 3438, -8987.6, 3431.2, -8991.6, 3423.9, -8994.9, 3416.6, -8998.2, 3409.3, -9001.5, 3402, -9004.7, 3394.7, -9008, 3387.4, -9011.3, 3380.1, -9014.5,
  3372.7, -9017.7, 3365.7, -9021.4, 3358.7, -9025.3, 3351.6, -9029.2, 3344.6, -9033, 3337.6, -9036.9, 3330.6, -9040.8, 3324.1, -9045.3, 3318.1, -9050.5, 3312, -9055.8,
  3306, -9061, 3299.9, -9066.3, 3293.8, -9071.4, 3287.6, -9076.4, 3281.3, -9081.4, 3275.1, -9086.4, 3268.8, -9091.4, 3262.6, -9096.4, 3256.1, -9101.1, 3248.7, -9103.8,
  3241.1, -9106.3, 3233.5, -9108.8, 3225.9, -9111.3, 3218.3, -9113.8, 3210.7, -9116.3, 3203.1, -9118.9, 3195.6, -9121.5, 3188, -9124.2, 3180.5, -9126.8, 3173, -9129.6,
  3166.2, -9133.7, 3159.5, -9138.1, 3152.7, -9142.4, 3146, -9146.8, 3139.4, -9151.2, 3132.8, -9155.7, 3126.2, -9160.2, 3119.5, -9164.7, 3112.7, -9168.8, 3105.6, -9172.6,
  3098.6, -9176.4, 3091.5, -9180.2, 3084.5, -9183.9, 3077.4, -9187.7, 3070.4, -9191.5, 3063.3, -9195.3, 3056.3, -9199.1, 3049.3, -9202.9, 3042.2, -9206.7, 3035.2, -9210.5,
  3028.1, -9214.3, 3021.1, -9218.1, 3014, -9221.8, 3007, -9225.6, 2999.9, -9229.4, 2992.9, -9233.2, 2985.8, -9237, 2978.8, -9240.8, 2971.8, -9244.6, 2964.7, -9248.4,
  2957.7, -9252.2, 2950.6, -9256, 2943.6, -9259.7, 2936.4, -9263.3, 2929.2, -9266.7, 2921.9, -9270.1, 2914.6, -9273.4, 2907.4, -9276.8, 2900.1, -9280.1, 2892.9, -9283.5,
  2885.6, -9286.8, 2878.4, -9290.2, 2871.3, -9294.1, 2864.4, -9298, 2857.4, -9301.9, 2850.4, -9305.9, 2843.5, -9309.8, 2836.5, -9313.7, 2829.5, -9317.5, 2822.2, -9320.9,
  2815, -9324.3, 2807.7, -9327.6, 2800.4, -9331, 2793.2, -9334.3, 2785.9, -9337.7, 2778.6, -9341, 2771.5, -9344.6, 2764.5, -9348.5, 2757.5, -9352.4, 2750.5, -9356.3,
  2743.5, -9360.2, 2736.5, -9364.1, 2729.6, -9368, 2722.6, -9371.8, 2715.7, -9376, 2709.1, -9380.5, 2702.6, -9385.1, 2696, -9389.6, 2689.4, -9394.2, 2682.8, -9398.7,
  2676.4, -9403.5, 2670.3, -9408.7, 2664.2, -9413.8, 2658.1, -9419, 2652.3, -9424.5, 2646.8, -9430.3, 2641.4, -9436.2, 2636.6, -9442.5, 2632.6, -9449.4, 2628.5, -9456.3,
  2624.5, -9463.3, 2620.4, -9470.2, 2616.4, -9477.1, 2612.4, -9484, 2608.5, -9491, 2605.3, -9498.3, 2602.2, -9505.7, 2599.1, -9513, 2596, -9520.4, 2592.9, -9527.8,
  2589.8, -9535.1, 2586.6, -9542.5, 2583.5, -9549.9, 2580.4, -9557.3, 2577.3, -9564.6, 2574.2, -9572, 2571.1, -9579.4, 2567.9, -9586.7, 2564.8, -9594.1, 2561.7, -9601.5,
  2558.6, -9608.8, 2555.4, -9616.2, 2551.8, -9623.3, 2548.2, -9630.5, 2544.6, -9637.6, 2541, -9644.7, 2537.4, -9651.9, 2533.8, -9659, 2530.2, -9666.2, 2526.6, -9673.3,
  2523, -9680.4, 2519.3, -9687.6, 2515.7, -9694.7, 2512.1, -9701.9, 2508.5, -9709, 2504.9, -9716.1, 2501.2, -9723.2, 2497, -9730, 2492.8, -9736.9, 2488.6, -9743.7,
  2484.4, -9750.5, 2480.3, -9757.3, 2476.1, -9764.1, 2471.9, -9770.9, 2467.7, -9777.7, 2463.5, -9784.5, 2459.2, -9791.3, 2454.2, -9797.5, 2448.5, -9803, 2442.7, -9808.6,
  2437, -9814.2, 2430.9, -9819.3, 2424.2, -9823.6, 2417.4, -9827.9, 2410.5, -9831.8, 2402.8, -9833.9, 2395, -9835.7, 2387.2, -9837.5, 2379.4, -9838.9, 2371.4, -9839.4,
  2363.4, -9839.8, 2355.4, -9840.2, 2347.5, -9841.1, 2339.6, -9842.4, 2331.7, -9843.7, 2323.8, -9845.1, 2316.1, -9847.1, 2308.6, -9849.8, 2301.1, -9852.5, 2293.5, -9855.2,
  2286.3, -9858.6, 2279.5, -9862.8, 2272.9, -9867.3, 2266.9, -9872.5, 2260.9, -9877.8, 2254.8, -9883.1, 2248.7, -9888.2, 2242.4, -9893.1, 2236.2, -9898.1, 2229.9, -9903.1,
  2223.6, -9908.1, 2216.8, -9912.1, 2209.6, -9915.6, 2202.4, -9919.1, 2195.2, -9922.6, 2188.6, -9926.9, 2182.8, -9932.4, 2177.2, -9938.1, 2172.2, -9944.3, 2168.2, -9951.2,
  2164.3, -9958.1, 2160.3, -9965.1, 2156.3, -9972, 2152.4, -9979, 2148.4, -9985.9, 2144.4, -9992.9, 2140.5, -9999.8, 2136.4, -10006.7, 2132.4, -10013.6, 2128.3, -10020.5,
  2124.3, -10027.4, 2120.2, -10034.3, 2116.2, -10041.2, 2112.2, -10048.1, 2108.1, -10055.1, 2104.1, -10062, 2100, -10068.9, 2096, -10075.8, 2092, -10082.7, 2087.9, -10089.6,
  2083.9, -10096.5, 2079.8, -10103.4, 2075.7, -10110.3, 2071.6, -10117.1, 2067.5, -10124, 2063.4, -10130.8, 2059.2, -10137.6, 2053.9, -10143.5, 2047.8, -10148.6, 2040.8, -10152.2,
  2033.2, -10154.7, 2025.6, -10157.2, 2018.1, -10159.9, 2010.6, -10162.7, 2003.1, -10165.5, 1995.6, -10168.3, 1988.7, -10172.2, 1982.6, -10177.3, 1976.8, -10182.8, 1972.4, -10189.4,
  1968.2, -10196.2, 1964.3, -10203.2, 1961.9, -10210.8, 1959.8, -10218.5, 1957.7, -10226.2, 1955.6, -10233.9, 1953.7, -10241.7, 1953, -10249.6, 1952.4, -10257.6, 1951.8, -10265.6,
  1951.2, -10273.6, 1950.7, -10281.5, 1949.7, -10289.4, 1945.8, -10296.2, 1941.3, -10302.8, 1936, -10308.8, 1930.3, -10314.4, 1924.7, -10320.1, 1919, -10325.7, 1913.3, -10331.4,
  1907.4, -10336.7, 1901.3, -10341.9, 1895.2, -10347.1, 1889.1, -10352.2, 1883.5, -10357.9, 1879.2, -10364.6, 1874.9, -10371.4, 1870.7, -10378.2, 1866.5, -10385, 1862.2, -10391.7,
  1857.8, -10398.4, 1852.1, -10404, 1846.2, -10409.3, 1840.2, -10414.6, 1834.3, -10420, 1828.3, -10425.3, 1822.3, -10430.6, 1816, -10435.5, 1809.6, -10440.3, 1803.2, -10445.1,
  1796.8, -10449.9, 1790.4, -10454.7, 1784, -10459.5, 1777.6, -10464.3, 1771.2, -10469, 1764.6, -10473.7, 1758, -10478.2, 1751.4, -10482.7, 1744.8, -10487.2, 1738.2, -10491.8,
  1731.6, -10496.3, 1725.2, -10501, 1719.4, -10506.5, 1713.7, -10512.1, 1708, -10517.7, 1702.3, -10523.4, 1696.7, -10529, 1690.7, -10534.3, 1684.1, -10538.8, 1677.4, -10543.2,
  1670.8, -10547.6, 1664.1, -10552.1, 1657.4, -10556.5, 1650.9, -10561.1, 1644.9, -10566.4, 1639, -10571.8, 1633.1, -10577.1, 1627.1, -10582.5, 1621.2, -10587.9, 1615.3, -10593.2,
  1609.4, -10598.7, 1604.2, -10604.7, 1599.2, -10611, 1595.3, -10617.9, 1591.7, -10625.1, 1588, -10632.2, 1584.3, -10639.3, 1579.6, -10645.5, 1573.3, -10650.4, 1567, -10655.3,
  1560.6, -10660.1, 1554.3, -10665, 1547.9, -10669.9, 1541.7, -10674.9, 1535.7, -10680.2, 1529.8, -10685.6, 1523.9, -10690.9, 1517.9, -10696.3, 1512, -10701.7, 1506, -10707,
  1500.1, -10712.4, 1494.1, -10717.7, 1488.2, -10723.1, 1482.3, -10728.4, 1476.3, -10733.8, 1470.4, -10739.2, 1464.5, -10744.6, 1459.6, -10750.8, 1454.9, -10757.3, 1450.2, -10763.8,
  1445.5, -10770.3, 1440.7, -10776.6, 1434.5, -10781.5, 1427.7, -10785.6, 1420.8, -10789.8, 1414, -10793.9, 1407, -10797.9, 1399.9, -10801.5, 1392.8, -10805.2, 1385.4, -10808.1,
  1378.6, -10810.1,
];
const NORTH_MAP = [
  3059.9, 3059.5, 3059, 3058.6, 3058.1, 3057.6, 3057.3, 3057.2, 3057.3, 3057.5, 3057.7, 3057.8, 3057.6, 3057.4, 3057, 3056.5, 3056.1, 3055.6, 3055.1, 3054.6,
  3054.3, 3054, 3053.9, 3053.9, 3054, 3054.2, 3054.5, 3054.9, 3055.4, 3055.9, 3056.3, 3056.8, 3057.3, 3057.8, 3058.3, 3058.7, 3059.2, 3059.7, 3060.2, 3060.7,
  3061.1, 3061.6, 3061.8, 3061.7, 3061.4, 3060.9, 3060.4, 3059.9, 3059.5, 3059.3, 3059.5, 3059.9, 3060.4, 3060.9, 3061.3, 3061.8, 3062.3, 3062.8, 3063.3, 3063.7,
  3064.2, 3064.7, 3065.2, 3065.5, 3065.6, 3065.4, 3065, 3064.5, 3064, 3063.5, 3063, 3062.6, 3062.1, 3061.6, 3061.1, 3060.6, 3060.2, 3059.7, 3059.2, 3058.8,
  3058.6, 3058.6, 3058.9, 3059.3, 3059.7, 3060.1, 3060.4, 3060.6, 3060.7, 3060.7, 3060.6, 3060.5, 3060.3, 3060.2, 3060, 3059.8, 3059.7, 3059.5, 3059.3, 3059.1,
  3058.9, 3058.7, 3058.6, 3058.4, 3058.2, 3058, 3057.8, 3057.6, 3057.5, 3057.3, 3057.1, 3057, 3056.9, 3056.9, 3056.9, 3057, 3057, 3057.2, 3057.3, 3057.5,
  3057.7, 3058, 3058.3, 3058.7, 3059.1, 3059.4, 3059.6, 3059.5, 3059.1, 3058.6, 3058.1, 3057.7, 3057.2, 3056.7, 3056.2, 3055.7, 3055.3, 3054.8, 3054.3, 3053.8,
  3053.3, 3052.9, 3052.4, 3051.9, 3051.4, 3051, 3050.7, 3050.5, 3050.4, 3050.4, 3050.4, 3050.2, 3049.9, 3049.4, 3049, 3048.5, 3048, 3047.5, 3047, 3046.6,
  3046.1, 3045.6, 3045.1, 3044.6, 3044.2, 3043.7, 3043.3, 3043.1, 3043.1, 3043.2, 3043.4, 3043.7, 3044, 3044.4, 3044.7, 3045.1, 3045.4, 3045.8, 3046.1, 3046.4,
  3046.6, 3046.7, 3046.7, 3046.6, 3046.4, 3046.2, 3046, 3045.8, 3045.6, 3045.5, 3045.4, 3045.4, 3045.5, 3045.8, 3046.2, 3046.7, 3047.2, 3047.7, 3048.2, 3048.6,
  3049.1, 3049.6, 3050.1, 3050.6, 3051, 3051.5, 3052, 3052.5, 3053, 3053.4, 3053.9, 3054.4, 3054.9, 3055.4, 3055.8, 3056.3, 3056.8, 3057.3, 3057.8, 3058.2,
  3058.7, 3059.2, 3059.7, 3060.2, 3060.6, 3061.1, 3061.6, 3062.1, 3062.6, 3063, 3063.5, 3064, 3064.4, 3064.6, 3064.4, 3064, 3063.5, 3063, 3062.5, 3062,
  3061.6, 3061.1, 3060.6, 3060.1, 3059.6, 3059.2, 3058.7, 3058.2, 3057.7, 3057.2, 3056.8, 3056.3, 3055.9, 3055.6, 3055.1, 3054.6, 3054.2, 3053.7, 3053.2, 3052.7,
  3052.2, 3051.8, 3051.3, 3050.8, 3050.3, 3049.8, 3049.4, 3048.9, 3048.4, 3047.9, 3047.4, 3047, 3046.7, 3046.8, 3047, 3047.4, 3047.8, 3048.1, 3048.3, 3048.7,
  3049.1, 3049.5, 3050, 3050.5, 3051, 3051.5, 3051.9, 3052.4, 3052.9, 3053.4, 3053.9, 3054.3, 3054.8, 3055.3, 3055.8, 3056.3, 3056.7, 3057.2, 3057.7, 3058.2,
  3058.7, 3059.1, 3059.6, 3060.1, 3060.3, 3060.1, 3059.7, 3059.2, 3058.7, 3058.3, 3057.8, 3057.3, 3056.9, 3056.8, 3057, 3057.5, 3057.9, 3058.4, 3058.9, 3059.4,
  3059.9, 3060.3, 3060.8, 3061.3, 3061.8, 3062.3, 3062.7, 3063, 3062.9, 3062.5, 3062, 3061.5, 3061, 3060.5, 3060.1, 3059.6, 3059.1, 3058.6, 3058.1, 3057.7,
  3057.2, 3057, 3056.8, 3056.8, 3056.9, 3057, 3057, 3056.9, 3056.6, 3056.2, 3055.7, 3055.2, 3054.8, 3054.3, 3053.8, 3053.4, 3053.2, 3053.2, 3053.4, 3053.8,
  3054.3, 3054.8, 3055.2, 3055.7, 3056.2, 3056.7, 3057.2, 3057.6, 3058.1, 3058.6, 3059.1, 3059.6, 3060, 3060.4, 3060.5, 3060.5, 3060.3, 3060, 3059.7, 3059.4,
  3059, 3058.7, 3058.4, 3058.1, 3058, 3058, 3058.2, 3058.6, 3059.1, 3059.6, 3060, 3060.5, 3061, 3061.5, 3062, 3062.4, 3062.9, 3063.4, 3063.9, 3064.2,
  3064.3,
];

/** Where the road's level is 0 in the game (m above sea level): just under the race's lowest point, the run-up below hairpin 5. */
export const DATUM = 2915;
const STEP = 8;
const NS = SPINE.length / 2;
const NN = NORTH.length / 2;
const LEN = (NS - 1) * STEP;
const NLEN = (NN - 1) * STEP;
// The heights as driven. The map's (SRTM, 30 m) along a road cut into a
// hillside are noisy: held to the road's real grades they came out as a
// staircase up the climb (dead level for up to 240 m, then 9%) and a
// switchback of 10-20 m bumps along the valley in Lahaul. Real roads here
// climb steadily (BRO holds NH-3 to about 7-8% at most; the drives show no
// level shelves between the hairpins) and run gently along the river's
// terrace. So: smoothed along the road (Gaussian, sigma in 8 m samples),
// never down on the way up, the level top round the gate and the portal (from
// about 115 m short of the gate) kept as it is, both ends where they are.
const gauss = (h, i, sigma, at) => {
  const R = Math.ceil(sigma * 3);
  let a = 0;
  let w = 0;
  for (let k = -R; k <= R; k++) {
    const g = Math.exp(-(k * k) / (2 * sigma * sigma));
    a += at(i + k) * g;
    w += g;
  }
  return a / w;
};
function gradeClimb(h, sigma, P) {
  const n = h.length;
  const top = h[n - 1];
  // (reflected at the low end, so its slope carries on; the level top beyond P)
  const at = (i) => (i < 0 ? 2 * h[0] - h[Math.min(-i, n - 1)] : i >= P ? top : h[i]);
  const out = h.map((v, i) => (i < P ? gauss(h, i, sigma, at) : top));
  for (let i = 1; i < n; i++) out[i] = Math.max(out[i], out[i - 1]);
  // (eased up onto the level top over its last 190 m)
  const E = 24;
  const d = top - out[P - 1];
  for (let i = P - E; i < P; i++) {
    const t = (i - (P - E) + 1) / E;
    out[i] = Math.min(top, out[i] + d * t * t * (3 - 2 * t));
  }
  return out;
}
function gradeValley(h, sigma) {
  const n = h.length;
  // (the North Portal's end held where it is: reflected about it)
  const at = (i) => (i < 0 ? 2 * h[0] - h[Math.min(-i, n - 1)] : h[Math.min(n - 1, i)]);
  return h.map((v, i) => (i === 0 ? v : gauss(h, i, sigma, at)));
}
const HEIGHT = gradeClimb(HEIGHT_MAP, 14, 512);
const NORTH_HEIGHT = gradeValley(NORTH_MAP, 18);
// the portals (real metres, the map's frame) and the tunnel's line
const S_PORTAL = [SPINE[(NS - 1) * 2], SPINE[(NS - 1) * 2 + 1]];
const N_PORTAL = [NORTH[0], NORTH[1]];
const AXIS = (() => {
  const dx = N_PORTAL[0] - S_PORTAL[0];
  const dz = N_PORTAL[1] - S_PORTAL[1];
  const l = Math.hypot(dx, dz);
  return { x: dx / l, z: dz / l, real: l };
})();
/** The tunnel as the game has it (m): the real one is 9.02 km. */
export const TUNNEL_LEN = 1600;
/** How far the North Portal's side of the map moves south along the tunnel's line (real metres). */
export const NORTH_SHIFT = [AXIS.x * (AXIS.real - TUNNEL_LEN), AXIS.z * (AXIS.real - TUNNEL_LEN)];
/** Where a point of the north side's map lands (real metres in, the game's real metres out). */
export const shiftNorth = (x, z) => [x - NORTH_SHIFT[0], z - NORTH_SHIFT[1]];
// along the race: where it starts (u up the road from the Dhundi bridge),
// hairpins 5 and 6; the end in Lahaul (c on from the North Portal). A lap is
// one way along the road: up from the start to the end in Lahaul, or back down
// from there to the start; at each end the road is closed past a turning bay,
// and the race comes back the way it went (Track.shuttle)
const U_HIDDEN1 = 1756; // (how far down the road below the start the map's road is kept near, world/manali.js)
const U_RUNUP = 1876;
const U_START = 1996;
const U_BAY = 1894; // the turning bay below hairpin 4: where the way down parts round its island (on the way up's 6 m steps from the start)
const C_BAY = 2150; // the one in Lahaul, past the end and the finish grid
const U_H5 = 2246;
const U_H6 = 2894;
const C_BRIDGE0 = 142;
const C_BRIDGE1 = 246;
const C_JUNCTION = 330;
const C_FINISH = 2040;
const C_RUNOUT = 2240;
const C_HIDDEN0 = 2380; // (how far on the map's road is kept near)
const R_HAIRPIN = 9.5; // hairpins 5 and 6 at their apexes, widened
// the turning bays: the two ways part from the road's middle round a snow
// island over BAY_IN, round a half circle of BAY_R (the line's), and back
const BAY_IN = 24;
const BAY_R = 8;

// hairpin apexes widened: near the apex the road is a circle of radius Rh
// round a centre inside the bend; up to it the two arms part smoothly from
// their own spacing to the circle's (a keyhole, as a widened hairpin is)
function widenHairpin(pts, iApex, Rh) {
  const A = pts[iApex];
  const mid = [(pts[iApex - 7][0] + pts[iApex + 7][0]) / 2, (pts[iApex - 7][1] + pts[iApex + 7][1]) / 2];
  let ax = A[0] - mid[0];
  let az = A[1] - mid[1];
  const al = Math.hypot(ax, az);
  ax /= al;
  az /= al;
  const C = [A[0] - ax * Rh, A[1] - az * Rh];
  return pts.map((p, i) => {
    if (Math.abs(i - iApex) > 9) return p;
    const dx = p[0] - C[0];
    const dz = p[1] - C[1];
    const l = dx * ax + dz * az;
    const q = -dx * az + dz * ax;
    if (l >= 0) {
      const r = Math.hypot(dx, dz) || 1;
      const k = Rh / r;
      const f = Math.min(1, (9 - Math.abs(i - iApex)) / 3);
      return [C[0] + dx * (1 + (k - 1) * f), C[1] + dz * (1 + (k - 1) * f)];
    }
    const g = Math.max(0, Math.min(1, 1 + l / 40));
    const w = g * g * (3 - 2 * g);
    const want = Math.max(Math.abs(q), Rh * w);
    const nq = Math.sign(q || 1) * (Math.abs(q) + (want - Math.abs(q)) * w);
    return [C[0] + ax * l - az * nq, C[1] + az * l + ax * nq];
  });
}
const RAW = Array.from({ length: NS }, (_, i) => [SPINE[i * 2], SPINE[i * 2 + 1]]);
// The entry gate (satellite, the drives, Street View, Oct 2025): 92 m short
// of the South Portal on the level top of the climb, three stone pillars
// across the road under one gable, its middle pillar on the road's centre
// line. The way in keeps left (as India drives) through the left bay: the
// racing line eases over into it and back out again (gateShift, m, + right).
export const U_GATE = LEN - 92;
const GATE_BAY = 4.8; // m left of the road's centre line: the left bay's middle
const smooth01 = (a, e0, e1) => {
  const t = Math.max(0, Math.min(1, (a - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};
export const gateShift = (u) => -GATE_BAY * (1 - smooth01(Math.abs(u - U_GATE), 6, 55));
// (the way back down keeps left too: through the right bay as you go up)
function shiftThroughGate(pts, sign = 1) {
  return pts.map((p, i) => {
    const off = sign * gateShift(i * STEP);
    if (!off) return p;
    const a = pts[Math.max(0, i - 1)];
    const b = pts[Math.min(pts.length - 1, i + 1)];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    // (right of the way along: (-tz, tx))
    return [p[0] - ((b[1] - a[1]) / l) * off, p[1] + ((b[0] - a[0]) / l) * off];
  });
}
// (the real road's centre line, the hairpins widened: what the map's height profile follows)
const REAL_PTS = widenHairpin(widenHairpin(RAW, Math.round(U_H5 / STEP), R_HAIRPIN), Math.round(U_H6 / STEP), R_HAIRPIN);
const PTS = shiftThroughGate(REAL_PTS);
const PTS_DOWN = shiftThroughGate(REAL_PTS, -1);
const NPTS = Array.from({ length: NN }, (_, i) => shiftNorth(NORTH[i * 2], NORTH[i * 2 + 1]));

const lerpArr = (arr, f) => {
  const i = Math.max(0, Math.min(arr.length - 2, Math.floor(f)));
  return arr[i] + (arr[i + 1] - arr[i]) * Math.max(0, Math.min(1, f - i));
};
/** NH-3's height (m above sea level) at u m up it from the Dhundi bridge. */
export function roadHeight(u) {
  return lerpArr(HEIGHT, u / STEP);
}
// (the bridge over the Chandra: the map's heights dip into the river's valley
// across it, as the ground does; a bridge's deck runs straight from bank to
// bank instead, a little crowned, and the road eases onto it)
const rawNorth = (c) => lerpArr(NORTH_HEIGHT, c / STEP);
const DECK0 = rawNorth(C_BRIDGE0);
const DECK1 = rawNorth(C_BRIDGE1);
const deckHeight = (c) => {
  const f = (c - C_BRIDGE0) / (C_BRIDGE1 - C_BRIDGE0);
  return DECK0 + (DECK1 - DECK0) * f + 0.4 * Math.sin(Math.PI * Math.max(0, Math.min(1, f)));
};
/** The north road's height (m above sea level) at c m on from the North Portal. */
export function northHeight(c) {
  const EASE = 30;
  if (c <= C_BRIDGE0 - EASE || c >= C_BRIDGE1 + EASE) return rawNorth(c);
  if (c >= C_BRIDGE0 && c <= C_BRIDGE1) return deckHeight(c);
  // (onto the deck's line: the raw profile blended into the deck's own carried on)
  const t = c < C_BRIDGE0 ? (C_BRIDGE0 - c) / EASE : (c - C_BRIDGE1) / EASE;
  const w = t * t * (3 - 2 * t);
  return rawNorth(c) * w + deckHeight(c) * (1 - w);
}
// a polyline's point and direction at a distance along it
const along = (P, f) => {
  const i = Math.max(0, Math.min(P.length - 2, Math.floor(f)));
  const t = Math.max(0, Math.min(1, f - i));
  const a = P[i];
  const b = P[i + 1];
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const tx = (b[0] - a[0]) / l;
  const tz = (b[1] - a[1]) / l;
  return { x: a[0] + (b[0] - a[0]) * t, z: a[1] + (b[1] - a[1]) * t, tx, tz, rx: -tz, rz: tx };
};
const spineAt = (u) => along(PTS, u / STEP);
const spineDownAt = (u) => along(PTS_DOWN, u / STEP);
const northAt = (c) => along(NPTS, c / STEP);
const N_GAME_PORTAL = NPTS[0];

const geo = { origin: [300, -300], scale: 1, frame: 'manali', shift: { from: S_PORTAL, axis: [AXIS.x, AXIS.z], at: TUNNEL_LEN / 2, by: NORTH_SHIFT } };
const frame = geoFrame(geo);

const wp = [];
const add = (p, o) => wp.push([Math.round(p[0] * 10) / 10, Math.round(p[1] * 10) / 10, { r: 3, ...(o || {}) }]);
const W = 6;
// (every mark exactly where it's named: the steps between land on it)
const stepped = (a, b, marks) => {
  const out = new Set([a, b, ...marks.map(([v]) => v).filter((v) => v >= a && v <= b)]);
  for (let v = a; v < b; v += W) out.add(v);
  return [...out].sort((x, y) => x - y).filter((v, i, arr) => i === 0 || v - arr[i - 1] > 1.5 || marks.some(([w]) => w === v));
};
const SOUTH_MARKS = [[U_START, 'start'], [U_H5, 'h5'], [U_H6, 'h6'], [3400, 'snowWalls'], [U_GATE, 'gate'], [LEN - 6, 'sPortal']];
const NORTH_MARKS = [[0, 'nPortal'], [C_BRIDGE0, 'bridge0'], [C_BRIDGE1, 'bridge1'], [C_JUNCTION, 'junction'], [C_FINISH, 'finish']];
// (the way back down: the same marks, D for down)
const SOUTH_DOWN = [[U_START, 'startD'], [U_H5, 'h5D'], [U_H6, 'h6D'], [3400, 'snowWallsD'], [U_GATE, 'gateD'], [LEN - 6, 'sPortalD']];
const NORTH_DOWN = [[0, 'nPortalD'], [C_BRIDGE0, 'bridge0D'], [C_BRIDGE1, 'bridge1D'], [C_JUNCTION, 'junctionD'], [C_FINISH, 'finishD']];
const markOf = (v, list) => list.find(([w]) => w === v)?.[1];
const at = (a, mk, o) => add([a.x, a.z], mk || o ? { ...(mk ? { mark: mk } : {}), ...(o || {}) } : null);
/**
 * A turning bay (real metres): from the road's middle at p0, the way along t
 * parts to the left round the island and comes back on the right, a U-turn to
 * the right (as the traffic keeps left), to the middle again. [{ p, k }] (k:
 * 'in' where it parts, 'apex', 'out' where it's back on the middle).
 */
function turnBay(p0, t) {
  const r = [-t[1], t[0]];
  const pt = (a, d) => [p0[0] + t[0] * a + r[0] * d, p0[1] + t[1] * a + r[1] * d];
  const part = (a) => BAY_R * smooth01(a, 0, BAY_IN);
  const out = [];
  for (let a = 3; a <= BAY_IN + 1e-6; a += 3) out.push({ p: pt(a, -part(a)), k: a === 3 ? 'in' : null });
  const c = pt(BAY_IN, 0);
  const n = Math.ceil((Math.PI * BAY_R) / 2.5);
  for (let k = 1; k < n; k++) {
    const q = (Math.PI * k) / n;
    out.push({ p: [c[0] + (-r[0] * Math.cos(q) + t[0] * Math.sin(q)) * BAY_R, c[1] + (-r[1] * Math.cos(q) + t[1] * Math.sin(q)) * BAY_R], k: k === n >> 1 ? 'apex' : null });
  }
  for (let a = BAY_IN; a >= 3 - 1e-6; a -= 3) out.push({ p: pt(a, part(a)), k: a < 3 + 1e-6 ? 'out' : null });
  return out;
}
// from the start line up the climb to the South Portal (in by the gate's left bay)
for (const u of stepped(U_START, LEN - 6, SOUTH_MARKS)) at(spineAt(u), markOf(u, SOUTH_MARKS));
// the tunnel: straight on into the mountain and out at the North Portal
for (let t = 20; t < TUNNEL_LEN - 10; t += 40) add([S_PORTAL[0] + AXIS.x * t, S_PORTAL[1] + AXIS.z * t], t === 780 ? { mark: 'tunnelMid' } : null);
// out at the North Portal: down to the bridge, over the Chandra, left at the junction, on down the valley to the end
for (const c of stepped(0, C_BAY, NORTH_MARKS)) at(northAt(c), markOf(c, NORTH_MARKS), c === C_JUNCTION ? { r: 12 } : null);
// round the turning bay past it
{
  const a = northAt(C_BAY);
  for (const q of turnBay([a.x, a.z], [a.tx, a.tz])) add(q.p, { r: 1.5, ...(q.k ? { mark: { in: 'bayTopIn', apex: 'bayTop', out: 'bayTopOut' }[q.k] } : {}) });
}
// back up the valley, over the bridge, to the North Portal
for (const c of stepped(0, C_BAY, NORTH_DOWN).reverse()) at(northAt(c), markOf(c, NORTH_DOWN), c === C_JUNCTION ? { r: 12 } : null);
// back through the tunnel
for (let t = TUNNEL_LEN - 20; t > 10; t -= 40) add([S_PORTAL[0] + AXIS.x * t, S_PORTAL[1] + AXIS.z * t], t === 820 ? { mark: 'tunnelMidD' } : null);
// out of the South Portal, out by the gate's right bay, down round hairpins 6 and 5, past the start, round hairpin 4
for (const u of stepped(U_BAY, LEN - 6, SOUTH_DOWN).reverse()) at(spineDownAt(u), markOf(u, SOUTH_DOWN));
// round the turning bay below it
{
  const a = spineAt(U_BAY);
  for (const q of turnBay([a.x, a.z], [-a.tx, -a.tz])) add(q.p, { r: 1.5, ...(q.k ? { mark: { in: 'bayBotIn', apex: 'bayBot', out: 'bayBotOut' }[q.k] } : {}) });
}
// and back up round hairpin 4 to the grid
for (const u of stepped(U_BAY, U_START - W, [])) if (u > U_BAY) at(spineAt(u));

const { points, marks: m } = realRoute({ ...geo, radius: 4, spacing: 3, waypoints: wp });

// The road's height (game metres) at a point: the nearest of the climb, the
// tunnel and the north road, less the datum; nowhere near any (the lap's
// hidden end): deep underground.
const HIDDEN_Y = -600;
const nearestOn = (P, x, z, i0, i1) => {
  let best = Infinity;
  let bf = 0;
  for (let i = i0; i < i1; i++) {
    const a = P[i];
    const b = P[i + 1];
    const vx = b[0] - a[0];
    const vz = b[1] - a[1];
    const l2 = vx * vx + vz * vz || 1;
    const t = Math.max(0, Math.min(1, ((x - a[0]) * vx + (z - a[1]) * vz) / l2));
    const d2 = (a[0] + vx * t - x) ** 2 + (a[1] + vz * t - z) ** 2;
    if (d2 < best) {
      best = d2;
      bf = i + t;
    }
  }
  return [Math.sqrt(best), bf];
};
const SI0 = Math.floor((U_HIDDEN1 - 40) / STEP);
const NI1 = Math.min(NN - 1, Math.ceil((C_HIDDEN0 + 40) / STEP));
function realHeightAt(x, z) {
  const [dS, fS] = nearestOn(PTS, x, z, SI0, NS - 1);
  // (the tunnel: from the South Portal's height to the North Portal's)
  const tx = x - S_PORTAL[0];
  const tz = z - S_PORTAL[1];
  const a = tx * AXIS.x + tz * AXIS.z;
  const dT = a >= 0 && a <= TUNNEL_LEN ? Math.abs(-tx * AXIS.z + tz * AXIS.x) : Infinity;
  const [dN, fN] = nearestOn(NPTS, x, z, 0, NI1);
  const best = Math.min(dS, dT, dN);
  if (best > 40) return HIDDEN_Y + DATUM;
  if (best === dS) return roadHeight(fS * STEP);
  if (best === dT) return HEIGHT[NS - 1] + (NORTH_HEIGHT[0] - HEIGHT[NS - 1]) * (a / TUNNEL_LEN);
  return northHeight(fN * STEP);
}
const heightAt = (gx, gz) => realHeightAt(...frame.toReal(gx, gz)) - DATUM;

/** The roads, for world/manali.js: game metres, heights above the datum. */
export const ATAL_ROAD = {
  step: STEP,
  length: LEN,
  north: NLEN,
  hidden1: U_HIDDEN1,
  hidden0: C_HIDDEN0,
  runup: U_RUNUP,
  start: U_START,
  h5: U_H5,
  h6: U_H6,
  bridge: [C_BRIDGE0, C_BRIDGE1],
  junction: C_JUNCTION,
  finish: C_FINISH,
  runout: C_RUNOUT,
  tunnel: TUNNEL_LEN,
  frame,
  gate: U_GATE,
  /** The racing line's offset from the real road's centre line at u (m, + right): through the gate's left bay. */
  shiftAt: gateShift,
  /** The way back down's (+ right as you go up): through the right bay. */
  shiftDownAt: (u) => -gateShift(u),
  /** The turning bays: where the ways part (u below the start, c in Lahaul), over how far, the loop's radius. */
  bayBot: U_BAY,
  bayTop: C_BAY,
  bayIn: BAY_IN,
  bayR: BAY_R,
  /** The real road's centre line at u (the racing line less its way through the gate). */
  realAt(u) {
    const a = along(REAL_PTS, u / STEP);
    const [x, z] = frame.toGame(a.x, a.z);
    return { x, z, tx: a.tx, tz: a.tz, rx: a.rx, rz: a.rz, y: roadHeight(u) - DATUM };
  },
  /** At u m up NH-3 from the Dhundi bridge: centre line, direction up, right, height above the datum. */
  at(u) {
    const a = spineAt(u);
    const [x, z] = frame.toGame(a.x, a.z);
    return { x, z, tx: a.tx, tz: a.tz, rx: a.rx, rz: a.rz, y: roadHeight(u) - DATUM };
  },
  /** At c m on from the North Portal (its place in the game). */
  northAt(c) {
    const a = northAt(c);
    const [x, z] = frame.toGame(a.x, a.z);
    return { x, z, tx: a.tx, tz: a.tz, rx: a.rx, rz: a.rz, y: northHeight(c) - DATUM };
  },
  /** The tunnel at t m in from the South Portal. */
  tunnelAt(t) {
    const [x, z] = frame.toGame(S_PORTAL[0] + AXIS.x * t, S_PORTAL[1] + AXIS.z * t);
    return { x, z, tx: AXIS.x, tz: AXIS.z, rx: -AXIS.z, rz: AXIS.x, y: HEIGHT[NS - 1] + (NORTH_HEIGHT[0] - HEIGHT[NS - 1]) * (t / TUNNEL_LEN) - DATUM };
  },
};

export const ATAL = {
  id: 'atal',
  city: 'manali',
  rev: 1,
  name: 'ATAL TUNNEL',
  short: 'Atal Tunnel',
  tag: 'Atal Tunnel',
  tagline: 'Up the Dhundi hairpins in the snow, through the Atal Tunnel to Lahaul, and back',
  // a lap is one way along the road (Track.shuttle): up from the start to the
  // end in Lahaul (lap 1), back down to the start (lap 2), up again…; past
  // each end the race turns round a turning bay and comes back on the same
  // road, its whole width, meeting whoever is still on the other way. back:
  // the lap's way back down (it runs over the way up, but through the gate's
  // right bay: paved, where its line is off the way up's)
  shuttle: { ends: [m.finish, m.startD], back: [m.bayTopOut, m.bayBotIn], turns: [m.bayTop, m.bayBot], bays: [[m.bayTopIn, m.bayTopOut], [m.bayBotIn, m.bayBotOut]], paved: [[[m.gateD, -70], [m.gateD, 70]]] },
  // over the line at the end, the field pulls up past it in its finishing order, two by two as at the start (Track.parkSpot)
  finishGrid: { front: 90 },
  // the two-lane highway, ~7.5 m between its edge lines, its shoulders (the
  // tunnel and the bridge narrower: sections)
  halfWidth: 4.4,
  lanes: 2,
  sampleSpacing: 1.0,
  // (online, once the server has Manali: see ui/lobby.js)
  needs: 'manali',
  // a mountain road: no kerbs nor footpaths; snow banks an auto can run up
  // onto (not over), crash barriers over the drops, the real climb (Track:
  // heightAt), the mountains round it from the elevation model (world/manali.js)
  road: 'mountain',
  heightAt,
  // (the game's level 0, metres above sea level: scripts/geo/build-dem.mjs bakes the ground round the lap above it)
  datum: DATUM,
  // the tunnel: a roof over the road (the engines boom, the light goes)
  tunnels: [
    { from: [m.sPortal, 6], to: [m.nPortal, 0] },
    { from: [m.nPortalD, 0], to: [m.sPortalD, -6] },
  ],
  sections: [
    // the tunnel's carriageway: 8 m between its walkways' kerbs
    { from: [m.sPortal, 6], to: [m.nPortal, 0], hw: 4.0 },
    { from: [m.nPortalD, 0], to: [m.sPortalD, -6], hw: 4.0 },
    // the bridge over the Chandra: its deck between the trusses
    { from: [m.bridge0, -4], to: [m.bridge1, 4], hw: 3.9 },
    { from: [m.bridge1D, -4], to: [m.bridge0D, 4], hw: 3.9 },
    // the entry gate's bays, 7.4 m between their pillars (eased in and out over the 24 m either side): in by the left, out by the right
    { from: [m.gate, -14], to: [m.gate, 14], hw: 3.7 },
    { from: [m.gateD, -14], to: [m.gateD, 14], hw: 3.7 },
  ],
  // (a 6 km sprint: the cans about 6 to the kilometre, none in the run-up nor past the finish)
  nitroEvery: 160,
  env: {
    ground: [1, 1, 1],
    kerb: 'grey',
    junctions: 'open',
    studs: false,
    medianLine: 'none',
    busStops: false,
    tufts: false,
    parkTrees: 'none',
    gapTrees: 0,
    hoardings: { zone: 'none', side: 0 },
    lamps: 'none',
    // falling snow, not rain, when the race is set to rain (World.setRain)
    snow: true,
    // clear mountain air: a third of a city's haze (the peaks 5-10 km off stay in sight)
    fogScale: 0.38,
    // (trees past this aren't drawn: the ground paints the forest further off, world/terrain.js)
    // (trees drawn this far, m: past it they're a few pixels tall. 900 had them come up on the far
    // slopes as you closed in; 1400 is every tree there is (none grows more than 420 m from the road)
    // for some 6% more triangles. Phones keep 900: treeReachLite)
    treeReach: 1400,
    treeReachLite: 900,
    // (the peaks sharp, as the drives see them on a clear day: little of the far blur)
    dofScale: 0.25,
  },
  geo,
  points,
  marks: m,
  startBanner: 'banner_start_manali',

  zones: [
    { name: 'Manali-Leh Highway', kind: 'climb', from: [m.start, 0], to: [m.sPortal, 0], style: 'mountain' },
    { name: 'Atal Tunnel', kind: 'tunnel', from: [m.sPortal, 0], to: [m.nPortal, 0], style: 'mountain' },
    { name: 'Lahaul', kind: 'lahaul', from: [m.nPortal, 0], to: [m.finish, 0], style: 'mountain' },
    { name: 'Lahaul', kind: 'turn', from: [m.finish, 0], to: [m.finishD, 0], style: 'mountain' },
    { name: 'Lahaul', kind: 'lahaul', from: [m.finishD, 0], to: [m.nPortalD, 0], style: 'mountain' },
    { name: 'Atal Tunnel', kind: 'tunnel', from: [m.nPortalD, 0], to: [m.sPortalD, 0], style: 'mountain' },
    { name: 'Manali-Leh Highway', kind: 'descent', from: [m.sPortalD, 0], to: [m.startD, 0], style: 'mountain' },
    { name: 'Manali-Leh Highway', kind: 'turn', from: [m.startD, 0], to: [m.start, 0], style: 'mountain' },
  ],

  elevation: [],
  underpasses: [],
  dividedRoads: [],
  metro: null,
  stations: [],

  // what world/manali.js builds: the mountains (the elevation model, both
  // sides of the tunnel), snow, the deodar forest, the road below the start
  // and on past the finish, the South and North Portals, the bore, the green
  // bridge over the Chandra, crash barriers, snow banks, BRO's boards
  manali: { atal: true },

  // place names on the minimap (real metres, Manali's frame: the north side as the map moves it)
  mapLabels: [['DHUNDI', 60, 820], ['ATAL TUNNEL', 560, -1100], ['CHANDRA', -150, -2350], ['TELING', 820, -2300]],

  cityBounds: { minX: -1200, maxX: 900, minZ: -3300, maxZ: 1500 },
  gridBounds: { minX: -1400, maxX: 1100, minZ: -3500, maxZ: 1700 },
  // (no city: everything is world/manali.js's)
  cityFill: { style: 'manali', density: 0, places: false },
  streetChunk: 400,

  decor: {
    speedSigns: [],
  },
};
