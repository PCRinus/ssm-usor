// Written by tools/import/build_itm_reports.py.

export type ItmWorkbookFormat = 'timis' | 'bihor';

/** Each slot's signature field (ADR 051), in a Word template's form and in a workbook's PDF. */
export const itmReportSignatureFields = {
  legal_representative: 'itm_sig_legal_representative',
  head_of_service: 'itm_sig_head_of_service',
} as const;

/**
 * Where a workbook's signatures go once it is converted to PDF (ADR 051): a field of
 * `fieldWidth` by `fieldHeight` points under each slot's label, kept above `bottomMargin`, points
 * from the foot of the page. `labelsRow` is the template's row of the labels, before which the
 * workbook breaks the page when the fields find no room.
 */
export type ItmWorkbookSignatureLayout = {
  labelsRow: number;
  bottomMargin: number;
  fieldWidth: number;
  fieldHeight: number;
  labels: { legal_representative: string; head_of_service: string };
};

export const itmWorkbookSignatureLayouts: Record<ItmWorkbookFormat, ItmWorkbookSignatureLayout> = {
  timis: {
    labelsRow: 19,
    bottomMargin: 65,
    fieldWidth: 170,
    fieldHeight: 40,
    labels: {
      legal_representative: 'Titularul certificatului *3)',
      head_of_service: 'Conducătorul serviciului extern',
    },
  },
  bihor: {
    labelsRow: 19,
    bottomMargin: 77,
    fieldWidth: 170,
    fieldHeight: 40,
    labels: {
      legal_representative: 'Titularul certificatului *3)',
      head_of_service: 'de prevenire şi protecţie *4)',
    },
  },
};

const encoded: Record<ItmWorkbookFormat, string> = {
  timis:
    'UEsDBBQAAAAIAAAAil0ZJ74wLgEAAJYDAAATAAAAW0NvbnRlbnRfVHlwZXNdLnhtbK2TzU4CMRSF9z5F0y2ZdnBhjGFg4c9SWeAD' +
    '1PYO09C/9BaEt/fOgC4MgkZWTXvPOd9tczuZbb1jG8hoY2j4WNScQdDR2LBs+OviqbrlDIsKRrkYoOE7QD6bXk0WuwTIyByw4V0p' +
    '6U5K1B14hSImCFRpY/aq0DYvZVJ6pZYgr+v6RuoYCoRSlT6DTycP0Kq1K+xxS8f7RjI45Ox+L+xZDVcpOatVobrcBPONUh0IgpyD' +
    'BjubcEQCLo8S+srPgIPvhV4mWwNsrnJ5Vp5Ucuvke8yrtxhX4nTIkS5j21oNJuq1J4vAlEEZ7ACKd2JYhVc2jM7zBzHKYRlfuJGv' +
    '/DN9YNk5wEu/whB6ikzGeY4JaZAy/J3+OSm9u0oUBLnYXxIp+t/XhX4IDZgjbDl8q+kHUEsDBBQAAAAIAAAAil3yn0na6QAAAEsC' +
    'AAALAAAAX3JlbHMvLnJlbHOtksFOwzAMQO98ReT7mm5ICKGluyCk3SY0PsAkbhu1jaPEg+7viZBADI1pB45x7Odny+vNPI3qjVL2' +
    'HAwsqxoUBcvOh87Ay/5pcQ8qCwaHIwcycKQMm+Zm/UwjSqnJvY9ZFUjIBnqR+KB1tj1NmCuOFMpPy2lCKc/U6Yh2wI70qq7vdPrJ' +
    'gOaEqbbOQNq6Jaj9MdI1bG5bb+mR7WGiIGda/MooZEwdiYF51O+chlfmoSpQ0OddVte7/D2nnkjQoaC2nGgRU6lO4stav3Uc210J' +
    '58+MS0K3/7kcmoWCI3dZCWP8MtInN9B8AFBLAwQUAAAACAAAAIpdw2zwv+UAAAByAQAAEQAAAGRvY1Byb3BzL2NvcmUueG1sbZBN' +
    'S8RADIbv/oph7m22CiKl7d48KYgf4DXMxO6w88Ukbtd/72yRetBjeJ88vMmwPwevTlTYpTjqrt1pRdEk6+I86rfX++ZOKxaMFn2K' +
    'NOovYr2frgaTe5MKPZWUqYgjVlUUuTd51AeR3AOwOVBAbisRa/iRSkCpY5khozniTHC9291CIEGLgnARNnkz6h+lNZsyfxa/CqwB' +
    '8hQoCkPXdvDLCpXA/y6syUae2W3UsiztcrNytVEH748PL2v5xsXL8Yb0NFjTixNP0zPmVERZUmjEnZygkOJahqU49ANs5AB/3jR9' +
    'A1BLAwQUAAAACAAAAIpdNbsi84IAAACXAAAAEAAAAGRvY1Byb3BzL2FwcC54bWw9zLEKwjAQgOHdpwi3t6kOItK0izg76AOE5NoG' +
    'mruSO6W+vZkcfz74+3HPq/lgkcTk4Nh2YJACx0Szg9fz3lzAiHqKfmVCB18UGIdD/yi8YdGEYuqBxMGiul2tlbBg9tJWpioTl+y1' +
    'ZpktT1MKeOPwzkhqT113trgrUsTYbP8h2OEHUEsDBBQAAAAIAAAAil3n8dHhOgEAAEoCAAAPAAAAeGwvd29ya2Jvb2sueG1sjZFf' +
    'T8IwFMXf/RS1WcKTdF2ikWUbIaIJCQpB9JXU9Y419M/SFsFvbwfOgC/4dHt7c3895zQb7pVEn2CdMDrHtB9jBLo0XOh1jt+WTzf3' +
    'GDnPNGfSaMjxFzg8LK6ynbGbD2M2KOxrl+Pa+yYlxJU1KOb6pgEdJpWxivnQ2jVxjQXGXQ3glSRJHN8RxYTGR0Jq/8MwVSVKGJty' +
    'q0D7I8SCZD6od7VoHC6yVtW7gJ0rfkW2LSkycjI66Ogq0kwFb8+z8eMULUbz2WIZXLeTCQ+hYGRTEQ52wiluOd0yh0po4C9h+7z7' +
    'Aa72Uqv+3ArtV6PgHiNpSiZfO3KMi97po73raBTRNFpECc3ICe8SfCm8DB9zGU+TNKK3f9jk3EdAlHOL2nKwP6BxMsCo2kr5EO5m' +
    'emrYIZY2ii7i4htQSwMEFAAAAAgAAACKXeBClorHAAAAqAEAABoAAAB4bC9fcmVscy93b3JrYm9vay54bWwucmVsc62QzarCMBCF' +
    '9z5FmL2d1oXIxbSbywW3og8Q0ukPtknIjD99e4OiKLi4C1fDmWG+czjr6jIO6kSRe+80FFkOipz1de9aDfvd33wFisW42gzekYaJ' +
    'GKpytt7SYCT9cNcHVgniWEMnEn4Q2XY0Gs58IJcujY+jkSRji8HYg2kJF3m+xPjKgPKNqTa1hripC1C7KdB/2L5peku/3h5HcvLB' +
    'As8+HrgjkgQ1sSXR8Fwx3kaRJSrg5zCLb4ZhmYZU5jPJXT/s8a3g8gpQSwMEFAAAAAgAAACKXezAa/RrAgAAIw0AAA0AAAB4bC9z' +
    'dHlsZXMueG1s1Vdbb9owFH7fr7CsvbYmlFUwJam2SUx76UPLpEnTHkziJJZ8iWzTJv318yWBMNFBK0DiBZ9z/Pnz55PjC/Fdwxl4' +
    'IkpTKRIYXY8gICKTORVlAn8u5ldTCLTBIsdMCpLAlmh4l36ItWkZeawIMcAyCJ3Aypj6M0I6qwjH+lrWRNieQiqOjXVViXStCM61' +
    'G8QZGo9Gt4hjKmAaixWfc6NBJlfCWBnrEAjNj9wGbycQBLpvMrdSfn+8mkTTP9+JIAoziNIYdTxpXEixobuBIZDG+gU8YZbAmUML' +
    'zElwF5QTDe7JM3iQHAvXWWBOWRu6IxfIKqy0Xa2PjG+mfr7AGn6X6LT8Pff0qNy+cQmjjK0TNoYhkMY1NoYoMbcO6OxFW9vkC1sN' +
    'gcbj9qBLhdto/GkwwDd23qVUua2+4cwhlMaMFMYOULSsXGtkjVynMZJbI6e4lAIzR9mPGI4EvkITaCpfYZlkUgEqctIQW0y2ltxA' +
    'B+xmOAjvkV7KQXCL6xUfhA/Q3WvrDJuyjDD26Nh+FVs7pikGu2Xk9opYmzbZnRloguP4h2yBe0g7eRcvaIrOwHXN2rkMEtERuYL3' +
    'hdFScNJnAPcuqKSiLxbqCt59ZOjOOEMz52cWQJRffFO8Lik6oaROwttFvZan6P+ivnrgsUSCZ4XrBWn6j3phioGxxoM02Pg7bzZ6' +
    'dymcdQ37RI7PKPLfLWUPugOqorvB3yj3fsWXRM39xb+ReZJMu2XsVD6ZXajwiyjirbo4WOYZ03uuw/myLshTStr7DVD3Uhk8h7Ye' +
    'Q+socE/lBN67OmEDZcsVZYaKHQ8hy4k2f2/Sv1BLAwQUAAAACAAAAIpdjJ+5Cr8IAAA8JgAAGAAAAHhsL3dvcmtzaGVldHMvc2hl' +
    'ZXQxLnhtbK1azW7jOBK+91MQPm03ZmxL/o2QZOD4J3F+bEdxz+4eGYlOuC2JAkUl6Q4CLND3fYE99GGAPe5LTDewz7FPskXJli2T' +
    'VsbKAu2OVJ/qq2KpqihSOvzlyffQA+ERZcFRxajWK4gEDnNpcHdU+Tgf/dytoEjgwMUeC8hR5TOJKr8cvzt8ZPxTdE+IQEAQREeV' +
    'eyFCq1aLnHvi46jKQhIAsmDcxwJO+V0tCjnBbqLkezWzXm/XfEyDSspg8T/CwRYL6pABc2KfBCIl4cTDAtyP7mkYVY4PEwszfnwY' +
    '4jtyQ8THcMbRgoo5m4EABlmpHR/WsqtcClRy+IiTxVGlZ1i2mVySXPErJY/RxjGSA79l7JM8GbtHFQjYF8b8Gwd7krteX7Nv6o6S' +
    'QYAjLlng2BM2ezwj9O5egI4pVRzmRcn/yKfyTlSQj5+Sv4/UFfdHlWYFOXEkmP/n9NxYaqXXm8vrzex6o1vttAp1GkudRqZjGtVu' +
    't1CnudRprv2qdo12oU5rqdPa0OmYnUKd9lKnvYdOZ6nTyXRa1XqneDzdpU53D52Dpc7Bhm+tZqNQx6ivbmh9H60sDTbyoNpsvaK1' +
    'SgbD/IPZY6xSwVjnQuPV+2qsksFYZ4PRqprF0TNW6WCs88E4qHbNYq1VQhjrjGi/HolVShjrnDDMqvGKh6ukMNZZcVBt6KuplhZu' +
    'UuQDLPDxIWePiEsUKOVBD+5dlFQyFDsNPBqQG8EBpaCX9E8rCrED3QMaZET4A6kc9ybDv/SQUUceRgG0DuIR5BPBXOaxO+iAhzUB' +
    'piVBzYEfmMzsmpldc3+7AxLEPoU+baHnZykDWxPsk5eXvMXEwLSEgQkHYk5CxsUk9m8Jf3lBtZUE4geW0AfjfcH4Gtn4Gvubv2RO' +
    'FRzwGLRrKj6/vPwEZ9h14YJInvwtdsl//gkyh8WBxAscaWaONPd3pM/c2EMh+/FNYE8GO2QwzXoglhH4Cc3hji9YkCD3MPO+vPz3' +
    '7/+CfyP8JGUL/LSS9KTz37/CxIJg1qQJWXJQ6Hwrc75VynkUB9SRNn//d8DJHY0Ex5xI205MCy23M8vtMulTRXTDoDSP7PQU4ukw' +
    'n/Afv8VeTKUrcIlLUpTwLN3g2Qa5UKnbF6TZV+B5J/O8UyJmhAsKDy9YyKjhWwr5JwcQcJmQToaSnJ855FUHDzIHDxIHzX0ctHuz' +
    'qT1HgyHq9efjX8fz3nyIboZXw5u5Pe5dFpiFKS1rdfX9I3NDfJLePtly5PHGzYLe8JlgXjhsOc2lD1IbTzzZ09Xat7RdNfbMt3cO' +
    'F1VN9zspw9dzBH2AGy8IRu9cEi2+f/3xLeZYfP/67oP5XmOmX8bMCQkI5AzFEFUN56AMp8w++YhMOBVMZi5MTbeZHY2VYWaltpSM' +
    'FMmpIjlTJGNFcq5ILhTJpSK5UiQTRTL9f0VmEfOAfmG6uMwUq9dlrI6DdGFE6bZthwWCM1iPIPmjQRQSRzBOPSaXH8iPA+f7V41j' +
    'dhk3prfyAP/4jdKiEm2kJdpqFpdoYysyJ4qkr0gGmWSfQtQmbAmiEw3RqAxRX0N0WoZogB2Mop9xvDFTCkQeSCBXuoJo7JwpQR2X' +
    'sTynIXTxtSVPm//nirELRXKpSK4UyUSRTMs4PSM8YjiAspHlgxHUkiNiiBhe92ptFZcKkB9CUcLTp9BQXisDsjcl+YJqpgXVbVWL' +
    '6qmp1NO2pK9IBopkqEhGiuQ0k+yVqtpkLME0iTVM4yVTc78p2qGuzF4U//gmW6o2hd9EXNSEL95MDeUekRhF0ADgzKHciT3Zn3UD' +
    'uSxjbRysrIUw7QA7A4Ma8qsy5L//w79lXvD96wPlFIWcLYjcnIOZTGNhUsZCH8df8LpLycWCbnGrZPhMkVwrEntTki/Y9YrLSJdc' +
    'UvBwXD+sPeSeKjdBIw/2c6CZBwc5sJEHhzmwmQdHObCVB09zYDsPnuXATh4c58BuHjzPgQd58CIfhK0QXebRrRhd5dGtIE3y6FaU' +
    'pnl0K0yzPLoVp+s8uhUoO4+uI5XPkfXa2EgXx519Evv5GXiqwXLppF2ypKzt/VmXkyElkZa5X555vYZQtluWeZ1Sd/endjAJtJzD' +
    '8uElfuixz2RHHEbliUMMC32HhjgQeu7TNzgNzU5Ef93h9NlbiSdMyzsuz+vTgPHVrKb3+rw8u3yHU0x+UZ7cYb4fC1LMf1me38XB' +
    'HeEsjlbTsN7CVXkLzHHiMHmlhr0BjQjM7nobk/JV7+A42rGrXJ40JCz09Kyz8uG4ZzHXj//6DeNP1uientcuz8uJj/knhTY/zaw3' +
    'Mo3lTqaxsUJQRP2l6GCvpc50vr1puGznCv9QFY1U0elKJHcbF8c3H6/+BB3Rgt/7w9pC8yh1pipAp7POdiqMVQVoYdZ4p8K5qgBd' +
    'yTrfqXChKkCnsS52KlyqCtA6rMudCleqAnQC62qnwkSN9HTNsVf+CSawFxVXoeIdFKY12+ndteqdnRPlEzvbAD8x0h1wY68t8DmF' +
    '1QBOXiRku+5yeYA+NHRbs7OVkf32eVjgxrD2E0waSt+x0cQKeRKEB0Wv9urpor+pXfLnL802AfqmUSIUz88eucOeTRJRIGA6eNhx' +
    'T1f8e0Xh+fmeYHe6uNn9jjEdT23jzapP+B3pE8+LUPJ+DoYpn5gz8foLjiQ3tuWmNTE18qlp2Tp5r2HZDZ28adlNnbxl2S2dvG3Z' +
    'bZ28Y9kdnfzAsg90cqMOA6trEdOSez0qcgLIiRbpA9LXIgNAJoY2UoDMtMg1INdaNhsQe4edhjXQIkNAhlpkBMhIi5wCIrcxVWQM' +
    'yESLTAGZatlmgMx2IHB7DN39gUJYfTpUW2fq8WHIaSCmYfKJErpnnH6BuR97fbmDwom7/I5Afqx0hfkdhYs8soDcrlebFcTT+k6O' +
    'BQvlERT/LRNQ/MsTWUiEyxOowAVjYnVSyz6BikMU4pDwG/qFJPM4eJEWtfzqy8OBGzmAV9LPpLLPG9LTVY9Jv2zKPvw6/h9QSwEC' +
    'FAMUAAAACAAAAIpdGSe+MC4BAACWAwAAEwAAAAAAAAAAAAAAgAEAAAAAW0NvbnRlbnRfVHlwZXNdLnhtbFBLAQIUAxQAAAAIAAAA' +
    'il3yn0na6QAAAEsCAAALAAAAAAAAAAAAAACAAV8BAABfcmVscy8ucmVsc1BLAQIUAxQAAAAIAAAAil3DbPC/5QAAAHIBAAARAAAA' +
    'AAAAAAAAAACAAXECAABkb2NQcm9wcy9jb3JlLnhtbFBLAQIUAxQAAAAIAAAAil01uyLzggAAAJcAAAAQAAAAAAAAAAAAAACAAYUD' +
    'AABkb2NQcm9wcy9hcHAueG1sUEsBAhQDFAAAAAgAAACKXefx0eE6AQAASgIAAA8AAAAAAAAAAAAAAIABNQQAAHhsL3dvcmtib29r' +
    'LnhtbFBLAQIUAxQAAAAIAAAAil3gQpaKxwAAAKgBAAAaAAAAAAAAAAAAAACAAZwFAAB4bC9fcmVscy93b3JrYm9vay54bWwucmVs' +
    'c1BLAQIUAxQAAAAIAAAAil3swGv0awIAACMNAAANAAAAAAAAAAAAAACAAZsGAAB4bC9zdHlsZXMueG1sUEsBAhQDFAAAAAgAAACK' +
    'XYyfuQq/CAAAPCYAABgAAAAAAAAAAAAAAIABMQkAAHhsL3dvcmtzaGVldHMvc2hlZXQxLnhtbFBLBQYAAAAACAAIAP0BAAAmEgAA' +
    'AAA=',
  bihor:
    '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',
};

export function itmWorkbookTemplate(format: ItmWorkbookFormat): Uint8Array {
  return Uint8Array.from(atob(encoded[format]), (char) => char.charCodeAt(0));
}

/**
 * Each format's two signature labels as its template prints them, line by line: the
 * certificate holder's and the head of the external service's.
 */
export const itmReportSignatureLabels = {
  standard: {
    holder: ['Titularul certificatului*3)'],
    head: ['Conducătorul serviciului extern', 'de prevenire și protecție*4)'],
  },
  timis: {
    holder: ['Titularul certificatului *3)'],
    head: ['Conducătorul serviciului extern'],
  },
  bihor: {
    holder: ['Titularul certificatului *3)'],
    head: ['Conducătorul serviciului extern', 'de prevenire şi protecţie *4)'],
  },
  caras_severin: {
    holder: ['Titularul certificatului*2),'],
    head: ['Conducătorul serviciului extern de prevenire şi protecţie*3),'],
  },
  brasov: {
    holder: ['Titularul certificatului:*3)'],
    head: ['Conducătorul serviciului extern de prevenire şi protecţie,*4)'],
  },
} as const;
